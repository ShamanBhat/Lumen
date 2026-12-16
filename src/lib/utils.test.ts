import { describe, expect, it } from 'vitest';
import { EMAIL_RE, mapLimit, parseAddressList } from './utils';

describe('parseAddressList', () => {
  it('parses names, quotes and commas inside quotes', () => {
    expect(parseAddressList('"Lovelace, Ada" <ada@example.com>, bob@example.com; Carl <c@x.io>')).toEqual([
      { name: 'Lovelace, Ada', email: 'ada@example.com' },
      { email: 'bob@example.com' },
      { name: 'Carl', email: 'c@x.io' },
    ]);
  });

  it('returns an empty list for empty input', () => {
    expect(parseAddressList('  ')).toEqual([]);
  });
});

describe('EMAIL_RE', () => {
  it('accepts plain addresses and rejects junk', () => {
    expect(EMAIL_RE.test('a.b+c@example.co.uk')).toBe(true);
    expect(EMAIL_RE.test('not an email')).toBe(false);
    expect(EMAIL_RE.test('a@b')).toBe(false);
  });
});

describe('mapLimit', () => {
  it('preserves order and respects the concurrency limit', async () => {
    let active = 0;
    let peak = 0;
    const out = await mapLimit([1, 2, 3, 4, 5], 2, async (n) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10]);
    expect(peak).toBeLessThanOrEqual(2);
  });
});
