import { describe, expect, it } from 'vitest';
import { seasonStart } from './arena.js';
import { dayPoints, localDate } from './league.js';
import { eventsToIcs, materialBody } from './portal.js';
import { shortName } from './context.js';

describe('forecasters league', () => {
  const observed = { t_max: 20, t_min: 10, precip_mm: 0.2, wind_max: 6 };

  it('an exact forecast scores 30 points', () => {
    expect(dayPoints({ t_max: 20, t_min: 10, rain: false, wind_max: 6 }, observed)).toEqual({ tMax: 10, tMin: 10, rain: 5, wind: 5, total: 30 });
  });

  it('errors take points off, never below zero', () => {
    const p = dayPoints({ t_max: 22.5, t_min: 30, rain: true, wind_max: 8 }, observed);
    expect(p).toEqual({ tMax: 5, tMin: 0, rain: 0, wind: 3, total: 8 });
  });

  it('rain: the threshold is 0.5 mm', () => {
    expect(dayPoints({ t_max: 20, t_min: 10, rain: true, wind_max: 6 }, { ...observed, precip_mm: 0.5 }).rain).toBe(5);
  });

  it('the date is by Kyiv time, not UTC', () => {
    // 22:30 UTC 6 Oct is already 01:30 7 Oct in Kyiv (UTC+3).
    expect(localDate(new Date('2026-10-06T22:30:00Z'))).toBe('2026-10-07');
    expect(localDate(new Date('2026-10-06T22:30:00Z'), 1)).toBe('2026-10-08');
  });

  it('the season starts on 1 September', () => {
    expect(seasonStart(new Date('2026-10-06T00:00:00Z')).toISOString()).toBe('2026-09-01T00:00:00.000Z');
    expect(seasonStart(new Date('2027-03-01T00:00:00Z')).toISOString()).toBe('2026-09-01T00:00:00.000Z');
  });
});

describe('.ics', () => {
  it('escapes text and folds long lines without splitting a multibyte character', () => {
    const ics = eventsToIcs(
      [
        {
          id: 'e1',
          title: 'Διαγωνισμός, γύρος 1; τελικός',
          description: 'Γραμμή\nδεύτερη γραμμή '.repeat(8),
          place: null,
          starts_at: new Date('2026-10-20T09:00:00Z'),
          ends_at: null,
          updated_at: new Date('2026-10-06T09:00:00Z'),
        },
      ],
      'hgmk.example', 'Events',
    );
    expect(ics).toContain('SUMMARY:Διαγωνισμός\\, γύρος 1\\; τελικός');
    expect(ics).toContain('DTSTART:20261020T090000Z');
    expect(ics).toContain('DTEND:20261020T100000Z');
    for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(ics).not.toContain('�');
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain('DESCRIPTION:Γραμμή\\nδεύτερη γραμμή Γραμμή');
  });

  it('writes a whole-day row as all-day dates in Kyiv time, DTEND the day after', () => {
    const ics = eventsToIcs(
      [
        {
          id: 'e2',
          title: 'Deadline',
          description: '',
          place: null,
          starts_at: new Date('2026-12-03T22:00:00Z'),
          ends_at: new Date('2026-12-04T21:59:59Z'),
          updated_at: new Date('2026-11-27T09:00:00Z'),
          dates: 'deadline',
        },
      ],
      'hgmk.example', 'Events',
    );
    expect(ics).toContain('DTSTART;VALUE=DATE:20261204');
    expect(ics).toContain('DTEND;VALUE=DATE:20261205');
  });
});

describe('shortName', () => {
  it('keeps the first word and initials of the rest', () => {
    expect(shortName('Olena Petrenko')).toBe('O. P.');
    expect(shortName('  anna  maria smith ')).toBe('A. M. S.');
    expect(shortName('Solo')).toBe('S.');
    expect(shortName('  ')).toBe('');
  });
});


describe('a material link', () => {
  const material = (url: string) => materialBody.safeParse({ specialty: 'S', course: 1, subject: 'Sub', title: 'T', url }).success;

  it('is an http or https address, never a script', () => {
    expect(material('https://example.com/notes.pdf')).toBe(true);
    expect(material('http://example.com/')).toBe(true);
    expect(material('javascript:alert(1)')).toBe(false);
    expect(material('data:text/html,hi')).toBe(false);
  });
});
