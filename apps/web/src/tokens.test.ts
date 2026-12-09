// @vitest-environment node
import { describe, expect, it } from 'vitest';
// Through Vite, as the app reads them: typed by vite/client, no node types in a browser package.
import base from './ui/tokens.css?raw';
import product from './styles.css?raw';

// Every pair of the contrast decision meets its floor in both themes, read from the cascade
// the page really uses: the base `:root` palette of ui/tokens.css, then the product's `:root` overrides in styles.css. The Halloween
// event theme (`.theme-halloween`, always dark) is a scoped skin of one quiz type and is not read here.

type Theme = 'light' | 'dark';
type Rgba = { r: number; g: number; b: number; a: number };

/** Splits at `sep` outside parentheses. */
function splitTop(text: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === sep && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** Declarations of every plain `:root { … }` block of a sheet, later ones winning. */
function rootBlocks(source: string, into: Map<string, string>): Map<string, string> {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, '');
  let found = false;
  for (const match of clean.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    if ((match[1] ?? '').replace(/\s+/g, ' ').trim() !== ':root') continue;
    found = true;
    for (const decl of splitTop(match[2] ?? '', ';')) {
      const colon = decl.indexOf(':');
      if (colon < 0) continue;
      const name = decl.slice(0, colon).trim();
      if (name.startsWith('--')) into.set(name, decl.slice(colon + 1).replace(/\s+/g, ' ').trim());
    }
  }
  if (!found) throw new Error('no `:root { … }` block');
  return into;
}

const decls = rootBlocks(product, rootBlocks(base, new Map()));

/** The token's value in a theme, `light-dark()` picked and `var()` followed. */
function resolve(token: string, theme: Theme, seen: string[] = []): string {
  if (seen.includes(token)) throw new Error(`palette: var() cycle ${[...seen, token].join(' → ')}`);
  const raw = decls.get(token);
  if (raw === undefined) throw new Error(`palette: ${token} is not declared in a :root block`);
  return resolveValue(raw, theme, [...seen, token]);
}

function resolveValue(value: string, theme: Theme, seen: string[]): string {
  const v = value.trim();
  const ld = /^light-dark\(([\s\S]*)\)$/.exec(v);
  if (ld) {
    const branches = splitTop(ld[1] ?? '', ',');
    if (branches.length !== 2) throw new Error(`palette: light-dark() needs two values: ${v}`);
    return resolveValue(branches[theme === 'light' ? 0 : 1] ?? '', theme, seen);
  }
  const ref = /^var\(\s*(--[\w-]+)\s*(?:,([\s\S]*))?\)$/.exec(v);
  if (ref) {
    const name = ref[1] ?? '';
    if (!decls.has(name) && ref[2] !== undefined) return resolveValue(ref[2], theme, seen);
    return resolve(name, theme, seen);
  }
  return v;
}

function parseColor(value: string): Rgba {
  const v = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,8})$/.exec(v);
  if (hex) {
    let h = hex[1] ?? '';
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) throw new Error(`not a colour: ${value}`);
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  const rgb = /^rgba?\(([^)]*)\)$/.exec(v);
  if (rgb) {
    const [channels = '', alpha] = (rgb[1] ?? '').split('/');
    const parts = channels.split(/[\s,]+/).filter(Boolean);
    const extra = alpha ?? (parts.length === 4 ? parts[3] : undefined);
    const num = (s: string, max: number) => (s.endsWith('%') ? (parseFloat(s) / 100) * max : parseFloat(s));
    const [r = '', g = '', b = ''] = parts;
    return { r: num(r, 255), g: num(g, 255), b: num(b, 255), a: extra === undefined ? 1 : num(extra.trim(), 1) };
  }
  throw new Error(`not a colour this test reads: ${value}`);
}

const color = (token: string, theme: Theme) => parseColor(resolve(token, theme));

function over(top: Rgba, under: Rgba): Rgba {
  const mix = (t: number, u: number) => t * top.a + u * (1 - top.a);
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a: 1 };
}

function luminance({ r, g, b }: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(fg: Rgba, bg: Rgba): number {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const SURFACES = ['--surface-page', '--surface-sunken', '--surface-raised', '--surface-lift'];
const TONES = ['--accent', '--ok', '--caution', '--critical'];
const TINT = 0.15;

type Pair = { text: string; on: string; floor: number; tint?: boolean };

const pairs: Pair[] = [
  ...[...SURFACES, '--surface-chip'].map((on) => ({ text: '--text-primary', on, floor: 7 })),
  ...['--text-secondary', '--text-tertiary', '--accent', '--accent-bright', '--ok', '--caution', '--critical'].flatMap(
    (text) => SURFACES.map((on) => ({ text, on, floor: 4.5 })),
  ),
  ...['--text-secondary', ...TONES].map((text) => ({ text, on: '--surface-chip', floor: 4.5 })),
  { text: '--on-accent', on: '--accent', floor: 4.5 },
  { text: '--on-accent', on: '--accent-bright', floor: 4.5 },
  { text: '--on-critical', on: '--critical', floor: 4.5 },
  ...TONES.flatMap((text) => SURFACES.map((on) => ({ text, on, floor: 4.5, tint: true }))),
  // Product roles. The sun: PIN button and live-game banners; its ink marks deadlines on the page.
  { text: '--on-signal', on: '--signal', floor: 4.5 },
  ...SURFACES.map((on) => ({ text: '--signal-ink', on, floor: 4.5 })),
  // The dark face band (sign-in, home header).
  { text: '--deep-ink', on: '--deep', floor: 7 },
  { text: '--deep-ink-secondary', on: '--deep', floor: 4.5 },
  // Valentine box: rose words on the page and the projector stage, white on rose buttons.
  ...[...SURFACES, '--rose-soft', '--stage'].map((on) => ({ text: '--rose', on, floor: 4.5 })),
  { text: '--rose-bright', on: '--stage', floor: 4.5 },
  { text: '--on-rose', on: '--rose', floor: 4.5 },
  { text: '--stage-ink', on: '--stage', floor: 7 },
  { text: '--stage-ink-secondary', on: '--stage', floor: 4.5 },
  // In-game answers: white option text (semibold, 16 px on a phone) on each answer colour.
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ text: '--white', on: `--answer-${n}`, floor: 4.5 })),
];

// Answer buttons write `text-white`, not a token.
decls.set('--white', '#ffffff');

describe('AC4 palette contrast', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`AC4 ${theme}: the theme block parses and every token in it resolves`, () => {
      expect(decls.size).toBeGreaterThan(0);
      for (const token of [...SURFACES, '--surface-chip', '--text-primary', '--text-secondary', '--text-tertiary', '--accent', '--accent-bright', '--on-accent', '--on-critical', ...TONES]) {
        const c = color(token, theme);
        expect(c.a, `${theme} ${token} must be opaque`).toBe(1);
      }
    });

    for (const { text, on, floor, tint } of pairs) {
      const label = tint ? `${text} on its ${TINT * 100} % tint over ${on}` : `${text} on ${on}`;
      it(`AC4 ${theme}: ${label} ≥ ${floor}:1`, () => {
        const fg = color(text, theme);
        const surface = color(on, theme);
        const bg = tint ? over({ ...fg, a: TINT }, surface) : surface;
        const ratio = contrast(fg, bg);
        expect(ratio, `${theme}: ${label} is ${ratio.toFixed(2)}:1, floor ${floor}:1`).toBeGreaterThanOrEqual(floor);
      });
    }
  }
});
