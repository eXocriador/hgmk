import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sniff, stripJpeg, stripMp4File, stripPng, stripWebp } from './media.js';
import { showItem } from './valentines.js';

const b = (...parts: (string | number[])[]) => Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))));
const pad = (buf: Buffer) => Buffer.concat([buf, Buffer.alloc(32)]);

describe('sniff: type by first bytes', () => {
  it('knows images, video and audio', () => {
    expect(sniff(pad(b([0xff, 0xd8, 0xff, 0xe0])))).toEqual({ kind: 'image', ext: 'jpg' });
    expect(sniff(pad(b('\x89PNG\r\n\x1a\n')))).toEqual({ kind: 'image', ext: 'png' });
    expect(sniff(pad(b('GIF89a')))).toEqual({ kind: 'image', ext: 'gif' });
    expect(sniff(pad(b('RIFF\0\0\0\0WEBPVP8 ')))).toEqual({ kind: 'image', ext: 'webp' });
    expect(sniff(pad(b([0, 0, 0, 0x18], 'ftypqt  ')))).toEqual({ kind: 'video', ext: 'mp4' });
    expect(sniff(pad(b([0, 0, 0, 0x18], 'ftypisom')))).toEqual({ kind: 'video', ext: 'mp4' });
    expect(sniff(pad(b([0, 0, 0, 0x18], 'ftypM4A ')))).toEqual({ kind: 'audio', ext: 'm4a' });
    expect(sniff(pad(b([0x1a, 0x45, 0xdf, 0xa3])))).toEqual({ kind: 'video', ext: 'webm' });
    expect(sniff(pad(b([0x1a, 0x45, 0xdf, 0xa3])), 'audio/webm')).toEqual({ kind: 'audio', ext: 'weba' });
    expect(sniff(pad(b('ID3\x04')))).toEqual({ kind: 'audio', ext: 'mp3' });
    expect(sniff(pad(b([0xff, 0xfb, 0x90, 0x00])))).toEqual({ kind: 'audio', ext: 'mp3' });
    expect(sniff(pad(b([0xff, 0xf1, 0x50, 0x80])))).toEqual({ kind: 'audio', ext: 'aac' });
    expect(sniff(pad(b('OggS')))).toEqual({ kind: 'audio', ext: 'ogg' });
    expect(sniff(pad(b('RIFF\0\0\0\0WAVEfmt ')))).toEqual({ kind: 'audio', ext: 'wav' });
    expect(sniff(pad(b('fLaC')))).toEqual({ kind: 'audio', ext: 'flac' });
  });

  it('refuses what is not media, whatever the name or declared type says', () => {
    expect(sniff(pad(b('<html><script>')), 'image/jpeg')).toBeNull();
    expect(sniff(pad(b('<svg xmlns=')), 'image/svg+xml')).toBeNull();
    expect(sniff(pad(b('%PDF-1.7')), 'video/mp4')).toBeNull();
    expect(sniff(pad(b('MZ\x90\0')), 'audio/mpeg')).toBeNull();
    expect(sniff(pad(b([0, 0, 0, 0x18], 'ftypheic')))).toBeNull();
    expect(sniff(b('ab'))).toBeNull();
  });
});

/** An APP1 EXIF segment (big-endian TIFF) with orientation 6 and a GPS IFD pointer. */
function exifApp1(): Buffer {
  const tiff = Buffer.alloc(8 + 2 + 2 * 12 + 4);
  tiff.write('MM\0*', 0, 'latin1');
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(2, 8);
  tiff.writeUInt16BE(0x0112, 10);
  tiff.writeUInt16BE(3, 12);
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt16BE(6, 18);
  tiff.writeUInt16BE(0x8825, 22);
  tiff.writeUInt16BE(4, 24);
  tiff.writeUInt32BE(1, 26);
  tiff.writeUInt32BE(0, 30);
  const payload = Buffer.concat([b('Exif\0\0'), tiff, b('GPS46.6354N32.6169E')]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

describe('metadata stripping', () => {
  it('JPEG: EXIF, XMP and comments go, orientation and picture stay', () => {
    const app0 = b([0xff, 0xe0, 0, 6], 'JFIF');
    const com = b([0xff, 0xfe, 0, 7], 'hello');
    const scan = b([0xff, 0xda, 0, 4, 1, 2], 'PIXELS', [0xff, 0xd9]);
    const out = stripJpeg(Buffer.concat([b([0xff, 0xd8]), app0, exifApp1(), com, scan]));
    const text = out.toString('latin1');
    expect(text).not.toContain('GPS46');
    expect(text).not.toContain('hello');
    expect(text).toContain('PIXELS');
    expect(out.subarray(0, 2)).toEqual(b([0xff, 0xd8]));
    expect(out.subarray(2, 10)).toEqual(app0);
    // The rebuilt APP1 holds orientation 6 only.
    expect(out[11]).toBe(0xe1);
    expect(out.indexOf(b([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6]))).toBeGreaterThan(0);
  });

  it('PNG: text and eXIf chunks go', () => {
    const chunk = (type: string, data: string) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length);
      return Buffer.concat([len, b(type, data), Buffer.alloc(4)]);
    };
    const src = Buffer.concat([b('\x89PNG\r\n\x1a\n'), chunk('IHDR', '0123456789abc'), chunk('tEXt', 'Location\0Atlantis'), chunk('eXIf', 'GPS'), chunk('IDAT', 'PIXELS'), chunk('IEND', '')]);
    const out = stripPng(src).toString('latin1');
    expect(out).not.toContain('Atlantis');
    expect(out).not.toContain('eXIf');
    expect(out).toContain('PIXELS');
    expect(out).toContain('IEND');
  });

  it('WebP: EXIF and XMP chunks and their flags go, RIFF size follows', () => {
    const chunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4);
      len.writeUInt32LE(data.length);
      return Buffer.concat([b(type), len, data, data.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0)]);
    };
    const vp8x = Buffer.alloc(10);
    vp8x[0] = 0x0c;
    const body = Buffer.concat([chunk('VP8X', vp8x), chunk('VP8 ', b('PIXELS')), chunk('EXIF', b('GPS46.6N')), chunk('XMP ', b('<x:xmpmeta/>'))]);
    const out = stripWebp(Buffer.concat([b('RIFF'), Buffer.alloc(4), b('WEBP'), body]));
    expect(out.toString('latin1')).not.toContain('GPS46');
    expect(out.toString('latin1')).not.toContain('xmpmeta');
    expect(out.readUInt32LE(4)).toBe(out.length - 8);
    expect(out[20]! & 0x0c).toBe(0);
  });

  it('MP4/MOV: user data and metadata in moov and tracks become free boxes in place', async () => {
    const box = (type: string, ...children: Buffer[]) => {
      const data = Buffer.concat(children);
      const head = Buffer.alloc(8);
      head.writeUInt32BE(8 + data.length);
      head.write(type, 4, 'latin1');
      return Buffer.concat([head, data]);
    };
    const raw = (s: string) => b(s);
    const file = Buffer.concat([
      box('ftyp', raw('qt  ')),
      box('mdat', raw('FRAMES')),
      box('moov', box('mvhd', raw('hdr')), box('trak', box('tkhd', raw('t')), box('udta', raw('track-note'))), box('udta', box('\xa9xyz', raw('+46.63+032.61/'))), box('meta', raw('com.apple.quicktime.location.ISO6709'))),
    ]);
    const dir = mkdtempSync(join(tmpdir(), 'hgmk-mp4-'));
    const path = join(dir, 'v.mp4');
    writeFileSync(path, file);
    expect(await stripMp4File(path)).toBe(3);
    const out = readFileSync(path);
    expect(out.length).toBe(file.length);
    const text = out.toString('latin1');
    expect(text).not.toMatch(/udta|meta/);
    expect(text).toContain('FRAMES');
    expect(text).toContain('mvhd');
  });
});

describe('projector feed', () => {
  const row = { id: 'v1', to_name: 'Olena', body: 'Hi', media_kind: null, media_size: null, link: null, status: 'approved' as const, created_at: new Date(), name: 'Secret Author', color: 'sky', avatar: 'fox' };
  it('an anonymous author is not in it at all', () => {
    const shown = showItem({ ...row, anonymous: true });
    expect(shown.from).toBeNull();
    expect(JSON.stringify(shown)).not.toContain('Secret Author');
  });
  it('a signed author is', () => {
    expect(showItem({ ...row, anonymous: false }).from).toEqual({ name: 'Secret Author', color: 'sky', avatar: 'fox' });
  });
});
