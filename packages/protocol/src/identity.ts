import { NAME_MAX } from './game.js';
import { adjectives as ADJECTIVES, avatarNouns, feminineAdjective } from './i18n/uk.js';

/**
 * No email or password: name, colour, avatar. Profile lives in `players`; the
 * browser keeps only its secret key (localStorage). Lists are shared by the
 * server (validates) and the SPA (renders and generates).
 */

/** Colour is the circle behind the emoji; must work in both themes. */
export const COLORS = {
  coral: '#ff7a6b',
  amber: '#ffb547',
  lemon: '#f2d74e',
  lime: '#9bd65a',
  mint: '#4fd1a5',
  sky: '#55b8f0',
  azure: '#6d8cff',
  violet: '#a77bf3',
  pink: '#f27ab8',
  sand: '#d9b48f',
} as const;
export type ColorKey = keyof typeof COLORS;
export const COLOR_KEYS = Object.keys(COLORS) as ColorKey[];

/**
 * Nouns carry grammatical gender so the generator agrees the adjective.
 * Only emoji available on phones since 2019 at least.
 */
export const AVATARS = {
  fox: { emoji: '🦊', noun: avatarNouns.fox.noun, f: avatarNouns.fox.f },
  bear: { emoji: '🐻', noun: avatarNouns.bear.noun, f: avatarNouns.bear.f },
  cat: { emoji: '🐱', noun: avatarNouns.cat.noun, f: avatarNouns.cat.f },
  hedgehog: { emoji: '🦔', noun: avatarNouns.hedgehog.noun, f: avatarNouns.hedgehog.f },
  penguin: { emoji: '🐧', noun: avatarNouns.penguin.noun, f: avatarNouns.penguin.f },
  tiger: { emoji: '🐯', noun: avatarNouns.tiger.noun, f: avatarNouns.tiger.f },
  lion: { emoji: '🦁', noun: avatarNouns.lion.noun, f: avatarNouns.lion.f },
  raccoon: { emoji: '🦝', noun: avatarNouns.raccoon.noun, f: avatarNouns.raccoon.f },
  octopus: { emoji: '🐙', noun: avatarNouns.octopus.noun, f: avatarNouns.octopus.f },
  dolphin: { emoji: '🐬', noun: avatarNouns.dolphin.noun, f: avatarNouns.dolphin.f },
  whale: { emoji: '🐳', noun: avatarNouns.whale.noun, f: avatarNouns.whale.f },
  parrot: { emoji: '🦜', noun: avatarNouns.parrot.noun, f: avatarNouns.parrot.f },
  wolf: { emoji: '🐺', noun: avatarNouns.wolf.noun, f: avatarNouns.wolf.f },
  eagle: { emoji: '🦅', noun: avatarNouns.eagle.noun, f: avatarNouns.eagle.f },
  crab: { emoji: '🦀', noun: avatarNouns.crab.noun, f: avatarNouns.crab.f },
  dog: { emoji: '🐶', noun: avatarNouns.dog.noun, f: avatarNouns.dog.f },
  owl: { emoji: '🦉', noun: avatarNouns.owl.noun, f: avatarNouns.owl.f },
  panda: { emoji: '🐼', noun: avatarNouns.panda.noun, f: avatarNouns.panda.f },
  frog: { emoji: '🐸', noun: avatarNouns.frog.noun, f: avatarNouns.frog.f },
  koala: { emoji: '🐨', noun: avatarNouns.koala.noun, f: avatarNouns.koala.f },
  turtle: { emoji: '🐢', noun: avatarNouns.turtle.noun, f: avatarNouns.turtle.f },
  bee: { emoji: '🐝', noun: avatarNouns.bee.noun, f: avatarNouns.bee.f },
  monkey: { emoji: '🐵', noun: avatarNouns.monkey.noun, f: avatarNouns.monkey.f },
  shark: { emoji: '🦈', noun: avatarNouns.shark.noun, f: avatarNouns.shark.f },
  squirrel: { emoji: '🐿️', noun: avatarNouns.squirrel.noun, f: avatarNouns.squirrel.f },
  duck: { emoji: '🦆', noun: avatarNouns.duck.noun, f: avatarNouns.duck.f },
  zebra: { emoji: '🦓', noun: avatarNouns.zebra.noun, f: avatarNouns.zebra.f },
  llama: { emoji: '🦙', noun: avatarNouns.llama.noun, f: avatarNouns.llama.f },
  otter: { emoji: '🦦', noun: avatarNouns.otter.noun, f: avatarNouns.otter.f },
  lizard: { emoji: '🦎', noun: avatarNouns.lizard.noun, f: avatarNouns.lizard.f },
} as const;
export type AvatarKey = keyof typeof AVATARS;
export const AVATAR_KEYS = Object.keys(AVATARS) as AvatarKey[];


export function adjective(masc: string, feminine: boolean): string {
  return feminine ? feminineAdjective(masc) : masc;
}

export interface Look {
  name: string;
  color: ColorKey;
  avatar: AvatarKey;
}

const pick = <T>(list: readonly T[], rnd: () => number): T => list[Math.floor(rnd() * list.length)]!;

export function nameFor(avatar: AvatarKey, rnd: () => number = Math.random): string {
  const a = AVATARS[avatar];
  for (;;) {
    const name = `${adjective(pick(ADJECTIVES, rnd), a.f)} ${a.noun}`;
    if (name.length <= NAME_MAX) return name;
  }
}

export function randomLook(rnd: () => number = Math.random): Look {
  const avatar = pick(AVATAR_KEYS, rnd);
  return { avatar, color: pick(COLOR_KEYS, rnd), name: nameFor(avatar, rnd) };
}

export const isColor = (v: unknown): v is ColorKey => typeof v === 'string' && Object.hasOwn(COLORS, v);
export const isAvatar = (v: unknown): v is AvatarKey => typeof v === 'string' && Object.hasOwn(AVATARS, v);

/** Browser key to the profile: 32 bytes base64url. */
export const PLAYER_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const PLAYER_HEADER = 'x-hgmk-player';
