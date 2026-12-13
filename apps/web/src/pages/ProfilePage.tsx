import { Button } from '../ui/button';
import type { Look } from '@hgmk/protocol';
import { LogOut, Smartphone, Trash2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { randomLook } from '@hgmk/protocol';
import { del, post, put, type Stats } from '../api';
import { auth } from '../lib/auth';
import { LookEditor } from '../identity';
import { formatPoints, plural } from '../lib/format';
import { useApi } from '../lib/data';
import { playerToken, setPlayerToken } from '../lib/player';
import { ErrorNote, PageHeader, Section, useAction, useSession } from '../ui';
import { forms, profile as t } from '../i18n/uk';

export function ProfilePage() {
  const { me, reload } = useSession();
  const player = me.player;
  const stats = useApi<Stats>(player ? '/api/me/stats' : null);
  const [look, setLook] = useState<Look>(() => (player ? { name: player.name, color: player.color, avatar: player.avatar } : randomLook()));
  const { busy, error, act } = useAction();
  const [saved, setSaved] = useState(false);
  const [transfer, setTransfer] = useState(false);
  // Without a profile (host only) the form creates one instead of editing.
  const changed = !player || look.name.trim() !== player.name || look.color !== player.color || look.avatar !== player.avatar;

  return (
    <>
      <PageHeader eyebrow={t.title} title={player?.name ?? t.title} lead={t.lead} />

      <div className="grid gap-10 lg:grid-cols-[1fr_1fr]">
        <Section title={t.look}>
            <form
              className="grid gap-5"
              onSubmit={async (e) => {
                e.preventDefault();
                setSaved(false);
                const body = { ...look, name: look.name.trim() };
                const save = player
                  ? () => put('/api/me', body)
                  : () => post<{ token: string }>('/api/players', body).then((r) => setPlayerToken(r.token));
                if (await act(save)) {
                  setSaved(true);
                  await reload();
                }
              }}
            >
              <LookEditor
                value={look}
                onChange={(v) => {
                  setSaved(false);
                  setLook(v);
                }}
              />
              <ErrorNote error={error} />
              <Button type="submit" variant="primary" disabled={busy || !changed} reason={look.name.trim().length < 2 && t.nameShort}>
                {saved ? t.saved : player ? t.save : t.create}
              </Button>
            </form>
          </Section>

        <div className="grid content-start gap-10">
          {player && (
          <>
          <Section title={t.score}>
            {stats.data ? (
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Stat label={plural(stats.data.games, ...forms.games)} value={stats.data.games} />
                <Stat label={t.points} value={formatPoints(stats.data.points)} />
                <Stat label={plural(stats.data.wins, ...forms.wins)} value={stats.data.wins} />
                <Stat label={t.best} value={stats.data.best ?? '—'} />
                <Stat label={plural(stats.data.forecasts, ...forms.forecasts)} value={stats.data.forecasts} />
                <Stat label={t.practice} value={stats.data.practice} />
              </dl>
            ) : (
              <div className="skeleton h-40 rounded-surface" />
            )}
          </Section>

          <Section title={t.device}>
            <p className="-mt-1 text-sm text-ink-secondary">
              {t.deviceLead}
            </p>
            {transfer ? (
              <div className="grid justify-items-start gap-2">
                <div className="rounded-surface bg-white p-3">
                  <QRCodeSVG value={`${window.location.origin}/link#${playerToken() ?? ''}`} size={180} />
                </div>
                <p className="text-xs text-ink-tertiary">{t.deviceWarn}</p>
              </div>
            ) : (
              <Button className="justify-self-start" onClick={() => setTransfer(true)}>
                <Smartphone className="size-4" /> {t.showCode}
              </Button>
            )}
          </Section>

          <DeleteProfile />
          </>
          )}

          {me.admin && (
            <Section title={t.host}>
              <Button className="justify-self-start" onClick={() => void auth.signOut().finally(() => window.location.assign('/'))}>
                <LogOut className="size-4" /> {t.signOut}
              </Button>
            </Section>
          )}
        </div>
      </div>
    </>
  );
}

function DeleteProfile() {
  const { busy, error, act } = useAction();
  return (
    <Section title={t.deleteTitle}>
      <p className="-mt-1 text-sm text-ink-secondary">{t.deleteLead}</p>
      <ErrorNote error={error} />
      <Button
        className="justify-self-start text-critical"
        disabled={busy}
        onClick={() => {
          if (!confirm(t.deleteConfirm)) return;
          void act(() => del('/api/me')).then((ok) => {
            if (!ok) return;
            setPlayerToken(null);
            window.location.assign('/');
          });
        }}
      >
        <Trash2 className="size-4" /> {t.delete}
      </Button>
    </Section>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex flex-col-reverse gap-0.5 rounded-surface bg-sunken px-4 py-3">
      <dt className="text-xs text-ink-tertiary">{label}</dt>
      <dd className="font-display text-2xl font-medium tabular-nums">{value}</dd>
    </div>
  );
}
