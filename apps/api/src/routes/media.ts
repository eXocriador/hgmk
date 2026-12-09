import { open, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Player uploads: the type comes from the file's first bytes, never its name or the browser's word,
 * and what can carry a location (EXIF, XMP, a phone video's user data) is removed before anyone sees it.
 */

export const valentineDir = (dataDir: string) => join(dataDir, 'valentines');
export const mediaFile = (dataDir: string, id: string, ext: string) => join(valentineDir(dataDir), `${id}.${ext}`);

export type MediaKind = 'image' | 'video' | 'audio';
export interface Sniffed {
  kind: MediaKind;
  /** Stored as `<id>.<ext>`; the static sender takes the content type from it. */
  ext: string;
}

export const MEDIA_MAX: Record<MediaKind, number> = { image: 10 * 1024 * 1024, video: 50 * 1024 * 1024, audio: 20 * 1024 * 1024 };
export const SNIFF_BYTES = 16;

const ascii = (b: Buffer, at: number, s: string) => b.length >= at + s.length && b.toString('latin1', at, at + s.length) === s;

/** `declared` only splits containers that hold either sound or picture (WebM, Ogg). */
export function sniff(head: Buffer, declared = ''): Sniffed | null {
  if (head.length < 4) return null;
  const audioHint = declared.startsWith('audio/');
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { kind: 'image', ext: 'jpg' };
  if (ascii(head, 0, '\x89PNG\r\n\x1a\n')) return { kind: 'image', ext: 'png' };
  if (ascii(head, 0, 'GIF87a') || ascii(head, 0, 'GIF89a')) return { kind: 'image', ext: 'gif' };
  if (ascii(head, 0, 'RIFF') && ascii(head, 8, 'WEBP')) return { kind: 'image', ext: 'webp' };
  if (ascii(head, 0, 'RIFF') && ascii(head, 8, 'WAVE')) return { kind: 'audio', ext: 'wav' };
  if (ascii(head, 4, 'ftyp')) {
    const brand = head.toString('latin1', 8, 12);
    if (brand === 'M4A ' || brand === 'M4B ') return { kind: 'audio', ext: 'm4a' };
    // HEIC/AVIF stills share the box format; they are not video.
    if (/^(heic|heix|hevc|mif1|msf1|avif|avis)$/.test(brand)) return null;
    // QuickTime (iPhone) is served as mp4: every browser plays its H.264/HEVC that way.
    return audioHint ? { kind: 'audio', ext: 'm4a' } : { kind: 'video', ext: 'mp4' };
  }
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return audioHint ? { kind: 'audio', ext: 'weba' } : { kind: 'video', ext: 'webm' };
  if (ascii(head, 0, 'OggS')) return { kind: 'audio', ext: 'ogg' };
  if (ascii(head, 0, 'fLaC')) return { kind: 'audio', ext: 'flac' };
  if (ascii(head, 0, 'ID3')) return { kind: 'audio', ext: 'mp3' };
  // ADTS (AAC) has layer bits 00; an MPEG audio frame has them set.
  if (head[0] === 0xff && (head[1]! & 0xf6) === 0xf0) return { kind: 'audio', ext: 'aac' };
  if (head[0] === 0xff && (head[1]! & 0xe0) === 0xe0 && (head[1]! & 0x06) !== 0) return { kind: 'audio', ext: 'mp3' };
  return null;
}

/** EXIF orientation (1..8) from an APP1 payload, so a phone photo stays upright without the rest of EXIF. */
function exifOrientation(app1: Buffer): number | null {
  if (!ascii(app1, 0, 'Exif\0\0')) return null;
  const t = app1.subarray(6);
  if (t.length < 8) return null;
  const le = ascii(t, 0, 'II');
  const u16 = (o: number) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
  const u32 = (o: number) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  const ifd = u32(4);
  if (ifd + 2 > t.length) return null;
  const n = u16(ifd);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > t.length) return null;
    if (u16(e) === 0x0112) {
      const v = u16(e + 8);
      return v >= 1 && v <= 8 ? v : null;
    }
  }
  return null;
}

/** A minimal APP1 segment carrying only the orientation tag. */
function orientationSegment(value: number): Buffer {
  const tiff = Buffer.alloc(26);
  tiff.write('MM\0*', 0, 'latin1');
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8);
  tiff.writeUInt16BE(0x0112, 10);
  tiff.writeUInt16BE(3, 12);
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt16BE(value, 18);
  tiff.writeUInt32BE(0, 22);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

/** Drops APP1 (EXIF, XMP), APP13 (IPTC) and comments; keeps ICC and the picture. */
export function stripJpeg(src: Buffer): Buffer {
  const out: Buffer[] = [src.subarray(0, 2)];
  let orientation: number | null = null;
  let at = 2;
  while (at + 4 <= src.length && src[at] === 0xff) {
    const marker = src[at + 1]!;
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      out.push(src.subarray(at, at + 2));
      at += 2;
      continue;
    }
    if (marker === 0xda) break;
    const len = src.readUInt16BE(at + 2);
    const segment = src.subarray(at, at + 2 + len);
    if (marker === 0xe1) orientation ??= exifOrientation(segment.subarray(4));
    else if (marker !== 0xed && marker !== 0xfe) out.push(segment);
    at += 2 + len;
  }
  if (orientation && orientation !== 1) out.splice(out[1]?.[1] === 0xe0 ? 2 : 1, 0, orientationSegment(orientation));
  out.push(src.subarray(at));
  return Buffer.concat(out);
}

const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

export function stripPng(src: Buffer): Buffer {
  const out: Buffer[] = [src.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= src.length) {
    const len = src.readUInt32BE(at);
    const type = src.toString('latin1', at + 4, at + 8);
    const end = at + 12 + len;
    if (!PNG_DROP.has(type)) out.push(src.subarray(at, end));
    at = end;
    if (type === 'IEND') break;
  }
  return Buffer.concat(out);
}

export function stripWebp(src: Buffer): Buffer {
  const out: Buffer[] = [];
  let at = 12;
  while (at + 8 <= src.length) {
    const type = src.toString('latin1', at, at + 4);
    const len = src.readUInt32LE(at + 4);
    const end = at + 8 + len + (len & 1);
    if (type === 'VP8X') {
      const chunk = Buffer.from(src.subarray(at, end));
      chunk[8] = chunk[8]! & ~0x0c; // EXIF and XMP flags
      out.push(chunk);
    } else if (type !== 'EXIF' && type !== 'XMP ') out.push(src.subarray(at, end));
    at = end;
  }
  const body = Buffer.concat(out);
  const head = Buffer.alloc(12);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(body.length + 4, 4);
  head.write('WEBP', 8, 'latin1');
  return Buffer.concat([head, body]);
}

/** Rewrites an image file in place without its metadata. GIF carries none worth the risk of a parser. */
export async function stripImageFile(path: string, ext: string): Promise<void> {
  const strip = ext === 'jpg' ? stripJpeg : ext === 'png' ? stripPng : ext === 'webp' ? stripWebp : null;
  if (!strip) return;
  await writeFile(path, strip(await readFile(path)));
}

const MOOV_MAX = 32 * 1024 * 1024;

/**
 * ISO-BMFF (mp4, mov, m4a): user data and metadata boxes in `moov` and its tracks hold the phone's location
 * (`©xyz`, `com.apple.quicktime.location.ISO6709`). They are renamed to `free` in place: sizes and media offsets
 * stay valid, players skip them. Returns how many boxes were blanked.
 */
export async function stripMp4File(path: string): Promise<number> {
  const fh = await open(path, 'r+');
  try {
    const { size } = await fh.stat();
    const head = Buffer.alloc(16);
    let at = 0;
    while (at + 8 <= size) {
      await fh.read(head, 0, 16, at);
      let len = head.readUInt32BE(0);
      const type = head.toString('latin1', 4, 8);
      if (len === 1) len = Number(head.readBigUInt64BE(8));
      else if (len === 0) len = size - at;
      if (len < 8) return 0;
      if (type === 'moov') {
        if (len > MOOV_MAX) return 0;
        const moov = Buffer.alloc(len);
        await fh.read(moov, 0, len, at);
        const blanked = blankMeta(moov, 8, len, true);
        if (blanked) await fh.write(moov, 0, len, at);
        return blanked;
      }
      at += len;
    }
    return 0;
  } finally {
    await fh.close();
  }
}

function blankMeta(buf: Buffer, from: number, to: number, descend: boolean): number {
  let n = 0;
  let at = from;
  while (at + 8 <= to) {
    let len = buf.readUInt32BE(at);
    let headLen = 8;
    if (len === 1) {
      len = Number(buf.readBigUInt64BE(at + 8));
      headLen = 16;
    } else if (len === 0) len = to - at;
    if (len < headLen || at + len > to) break;
    const type = buf.toString('latin1', at + 4, at + 8);
    if (type === 'udta' || type === 'meta') {
      buf.write('free', at + 4, 'latin1');
      n++;
    } else if (descend && type === 'trak') n += blankMeta(buf, at + headLen, at + len, false);
    at += len;
  }
  return n;
}
