import { randomInt, randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import {
  ARENA_NAMESPACE,
  PIN_LENGTH,
  questionProblem,
  type Ack,
  type ClientEvents,
  type GameMode,
  type Question,
  type ServerEvents,
} from '@hgmk/protocol';
import { Server, type Namespace, type Socket } from 'socket.io';
import { Game, GameError, type Sink } from './game.js';
import type { GameStore } from './store.js';
import { hasSessionCookie } from '../routes/context.js';
import type { Player } from '../routes/players.js';
import { arena as m, players as pm } from '../i18n/uk.js';

export interface Host {
  userId: string;
}

export interface ArenaDeps {
  /** The site's origin: a handshake that carries the session cookie must come from it (no cross-site host). */
  origin: string;
  store: GameStore;
  host(cookie: string): Promise<Host | null>;
  player(token: unknown): Promise<Player | null>;
  loadQuiz(id: string): Promise<{ title: string; questions: Question[] } | null>;
  log: { warn(event: string, fields?: Record<string, unknown>): void; error(event: string, error: unknown): void };
}

interface SocketData {
  host: Host | null;
  player: Player | null;
  hostOf: string | null;
  playerOf: { gameId: string; key: string } | null;
}

type ArenaSocket = Socket<ClientEvents, ServerEvents, Record<string, never>, SocketData>;
type ArenaNs = Namespace<ClientEvents, ServerEvents, Record<string, never>, SocketData>;

/** Client events that answer through an acknowledgement. */
export const ACKED: ReadonlySet<string> = new Set(['host:create', 'host:attach', 'player:check', 'player:join', 'player:answer']);

const hostRoom = (gameId: string) => `h:${gameId}`;
const playerRoom = (gameId: string, key: string) => `p:${gameId}:${key}`;

const ok = <T>(data: T): Ack<T> => ({ ok: true, data });
const fail = (error: unknown): Ack<never> => ({
  ok: false,
  error: error instanceof GameError ? error.message : m.unexpected,
});

export class Arena {
  private games = new Map<string, Game>();
  private byPin = new Map<string, Game>();
  private sweeper: NodeJS.Timeout;
  readonly io: Server<ClientEvents, ServerEvents, Record<string, never>, SocketData>;
  private ns: ArenaNs;

  constructor(
    server: HttpServer,
    private readonly deps: ArenaDeps,
  ) {
    this.io = new Server(server, {
      path: '/api/socket',
      serveClient: false,
      cors: { origin: false },
      maxHttpBufferSize: 16 * 1024,
      // SameSite=Lax would let a sibling subdomain open a host socket with an admin's cookie; players send no cookie.
      allowRequest: (request, callback) => callback(null, !hasSessionCookie(request.headers.cookie) || request.headers.origin === deps.origin),
    });
    this.ns = this.io.of(ARENA_NAMESPACE);
    this.ns.use(async (socket, next) => {
      try {
        const [host, player] = await Promise.all([
          deps.host(socket.handshake.headers.cookie ?? ''),
          deps.player(socket.handshake.auth?.player),
        ]);
        socket.data.host = host;
        socket.data.player = player;
        socket.data.hostOf = null;
        socket.data.playerOf = null;
        next();
      } catch (error) {
        deps.log.error('arena_handshake_failed', error);
        next(new Error('handshake failed'));
      }
    });
    this.ns.on('connection', (socket) => this.wire(socket));
    this.sweeper = setInterval(() => this.sweep(), 60_000);
    this.sweeper.unref();
  }

  openLobbies(): { pin: string; title: string; players: number }[] {
    return [...this.games.values()]
      .filter((g) => !g.over && g.hostConnected)
      .map((g) => ({ pin: g.pin, title: g.title, players: g.standings().length }));
  }

  async close(): Promise<void> {
    clearInterval(this.sweeper);
    for (const g of this.games.values()) await g.abort();
    await new Promise<void>((resolve) => this.io.close(() => resolve()));
  }

  private sink: Sink = {
    host: (gameId, state) => this.ns.to(hostRoom(gameId)).emit('host:state', state),
    player: (gameId, key, state) => this.ns.to(playerRoom(gameId, key)).emit('player:state', state),
    closed: (gameId, key, reason) => {
      const room = key ? playerRoom(gameId, key) : `g:${gameId}`;
      this.ns.to(room).emit('game:closed', reason);
      if (key) void this.ns.in(room).socketsLeave([room, `g:${gameId}`]);
    },
  };

  private keyOf(socket: ArenaSocket): string | null {
    return socket.data.player ? `p:${socket.data.player.id}` : null;
  }

  private newPin(): string {
    for (;;) {
      const pin = String(randomInt(10 ** (PIN_LENGTH - 1), 10 ** PIN_LENGTH));
      if (!this.byPin.has(pin)) return pin;
    }
  }

  private hosted(socket: ArenaSocket): Game | null {
    const id = socket.data.hostOf;
    return id ? (this.games.get(id) ?? null) : null;
  }

  private wire(socket: ArenaSocket): void {
    // An event that answers through an ack is dropped without one: a handler would throw calling it, once per message.
    socket.use(([event, ...args], next) => {
      if (ACKED.has(event) && typeof args.at(-1) !== 'function') return;
      next();
    });
    const run = (fn: () => void | Promise<void>) => {
      Promise.resolve()
        .then(fn)
        .catch((error: unknown) => {
          if (!(error instanceof GameError)) this.deps.log.error('arena_event_failed', error);
        });
    };

    socket.on('host:create', (req, ack) =>
      run(async () => {
        try {
          const viewer = socket.data.host;
          if (!viewer) throw new GameError(m.hostAdminOnly);
          const quiz = await this.deps.loadQuiz(String(req.quizId));
          if (!quiz) throw new GameError(m.quizNotFound);
          const problem = quiz.questions.map(questionProblem).find(Boolean);
          if (problem) throw new GameError(m.quizBroken(problem));
          if (quiz.questions.length === 0) throw new GameError(m.noQuestions);
          const mode: GameMode = req.mode === 'teams' ? 'teams' : 'solo';
          const teams = mode === 'teams' ? [...new Set((req.teams ?? []).map((t) => String(t).trim()).filter(Boolean))].slice(0, 12) : [];
          if (mode === 'teams' && teams.length < 2) throw new GameError(m.teamsNeedTwo);
          const id = randomUUID();
          const pin = this.newPin();
          await this.deps.store.createGame({ id, quizId: String(req.quizId), title: quiz.title, mode, teams, pin, questions: quiz.questions, hostId: viewer.userId });
          const game = new Game({ id, pin, title: quiz.title, mode, teams, questions: quiz.questions }, this.deps.store, this.sink, undefined, (e) =>
            this.deps.log.error('arena_store_failed', e),
          );
          this.games.set(id, game);
          this.byPin.set(pin, game);
          ack(ok({ gameId: id }));
        } catch (error) {
          ack(fail(error));
        }
      }),
    );

    socket.on('host:attach', (req, ack) =>
      run(() => {
        try {
          if (!socket.data.host) throw new GameError(m.hostAdminOnly);
          const game = this.games.get(String(req.gameId));
          if (!game || game.over) throw new GameError(m.gameGone);
          if (socket.data.hostOf) this.games.get(socket.data.hostOf)?.hostDetached();
          socket.data.hostOf = game.id;
          void socket.join([hostRoom(game.id), `g:${game.id}`]);
          ack(ok(null));
          game.hostAttached();
        } catch (error) {
          ack(fail(error));
        }
      }),
    );

    const hostAction = (fn: (g: Game) => void | Promise<void>) => () =>
      run(async () => {
        const g = this.hosted(socket);
        if (!g) return;
        try {
          await fn(g);
        } catch (error) {
          if (error instanceof GameError) socket.emit('host:error', error.message);
          else throw error;
        }
      });
    socket.on('host:start', hostAction((g) => g.next()));
    socket.on('host:next', hostAction((g) => g.next()));
    socket.on('host:skip', hostAction((g) => g.next()));
    socket.on('host:end', hostAction((g) => g.end()));
    socket.on('host:kick', (key) => run(() => this.hosted(socket)?.kick(String(key))));

    socket.on('player:check', (pin, ack) =>
      run(() => {
        const game = this.byPin.get(String(pin).trim());
        if (!game || game.over) return ack({ ok: false, error: m.noPin });
        const key = this.keyOf(socket);
        ack(ok({ title: game.title, mode: game.mode, teams: game.teams, you: key ? game.playerName(key) : null }));
      }),
    );

    socket.on('player:join', (req, ack) =>
      run(async () => {
        try {
          const game = this.byPin.get(String(req.pin ?? '').trim());
          if (!game || game.over) throw new GameError(m.noPin);
          const key = this.keyOf(socket);
          const player = socket.data.player;
          if (!key || !player) throw new GameError(pm.pickName);
          const team = req.team ? String(req.team) : null;
          if (socket.data.playerOf && socket.data.playerOf.gameId !== game.id) this.leavePlayer(socket);
          const already = socket.data.playerOf?.gameId === game.id;
          if (!already) {
            await game.join({ key, playerId: player.id, name: player.name, color: player.color, avatar: player.avatar, team });
            socket.data.playerOf = { gameId: game.id, key };
            await socket.join([playerRoom(game.id, key), `g:${game.id}`]);
          }
          ack(ok(null));
          game.emitAll();
        } catch (error) {
          ack(fail(error));
        }
      }),
    );

    socket.on('player:answer', (answer, ack) =>
      run(async () => {
        try {
          const at = socket.data.playerOf;
          const game = at ? this.games.get(at.gameId) : undefined;
          if (!at || !game) throw new GameError(m.notInGame);
          await game.answer(at.key, answer);
          ack(ok(null));
        } catch (error) {
          ack(fail(error));
        }
      }),
    );

    socket.on('player:leave', () => run(() => this.leavePlayer(socket, true)));

    socket.on('disconnect', () => {
      const host = this.hosted(socket);
      host?.hostDetached();
      this.leavePlayer(socket);
    });
  }

  private leavePlayer(socket: ArenaSocket, explicit = false): void {
    const at = socket.data.playerOf;
    if (!at) return;
    socket.data.playerOf = null;
    void socket.leave(playerRoom(at.gameId, at.key));
    this.games.get(at.gameId)?.playerDetached(at.key, explicit);
  }

  private sweep(): void {
    const now = Date.now();
    for (const g of [...this.games.values()]) {
      const idle = now - g.lastActivity;
      const drop = () => {
        this.games.delete(g.id);
        if (this.byPin.get(g.pin) === g) this.byPin.delete(g.pin);
      };
      if (g.over && idle > 15 * 60_000) drop();
      else if (!g.started && !g.hostConnected && idle > 30 * 60_000) void g.end().then(drop);
      else if (idle > 3 * 3600_000) {
        this.deps.log.warn('arena_game_stale', { gameId: g.id });
        void g.end().then(drop);
      }
    }
  }
}
