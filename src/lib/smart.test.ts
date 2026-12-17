import { describe, expect, it } from 'vitest';
import { buildIcs, findCode, findEvent, findPhone, findTracking, findUnsubscribe } from './smart';

const sent = new Date(2025, 11, 10, 9).getTime();

describe('findCode', () => {
  it('finds codes next to a keyword', () => {
    expect(findCode('Your verification code is 482913.')).toBe('482913');
    expect(findCode('Sign-in code: 482 913')).toBe('482913');
    expect(findCode('123456 is your Lumen code')).toBe('123456');
  });
  it('ignores numbers without a keyword', () => {
    expect(findCode('Receipt #2231-4410, total $144.00')).toBeUndefined();
  });
});

describe('findTracking', () => {
  it('recognizes UPS numbers with spaces', () => {
    expect(findTracking('Your package 1Z 999 AA1 01 2345 6784 was delivered')).toMatchObject({
      carrier: 'UPS',
      value: '1Z999AA10123456784',
    });
  });
  it('needs the carrier name for bare digits', () => {
    expect(findTracking('Order 123456789012 shipped')).toBeUndefined();
    expect(findTracking('Shipped with FedEx, tracking 123456789012')?.carrier).toBe('FedEx');
  });
});

describe('findEvent', () => {
  it('parses invite times with a shared meridiem', () => {
    const e = findEvent({
      subject: 'Invitation: Design crit @ Thu Dec 17, 2pm – 3pm',
      text: 'Design crit\nThursday Dec 17 · 2:00 – 3:00pm · Room Atlas',
      date: sent,
    });
    expect(e?.title).toBe('Design crit');
    expect(e?.start).toEqual(new Date(2025, 11, 17, 14, 0));
    expect(e?.end).toEqual(new Date(2025, 11, 17, 15, 0));
  });
  it('rolls dates without a year into the next year', () => {
    const e = findEvent({ subject: 'Lunch?', text: 'Lunch on Jan 5 at 12:30', date: sent });
    expect(e?.start).toEqual(new Date(2026, 0, 5, 12, 30));
    expect(e?.end).toEqual(new Date(2026, 0, 5, 13, 30));
  });
  it('needs an event hint and a time', () => {
    expect(findEvent({ subject: 'Bill', text: 'Due Dec 17 at 2pm', date: sent })).toBeUndefined();
    expect(findEvent({ subject: 'Meeting', text: 'See you Dec 17', date: sent })).toBeUndefined();
  });
});

describe('findPhone', () => {
  it('accepts international or hinted numbers only', () => {
    expect(findPhone('Front desk: +1 (415) 555-0142')?.tel).toBe('tel:+14155550142');
    expect(findPhone('call me on 0151 2345 6789')?.tel).toBe('tel:015123456789');
    expect(findPhone('Receipt #2231-4410 9921')).toBeUndefined();
  });
});

describe('findUnsubscribe', () => {
  it('prefers an unsubscribe link and rejects unsafe schemes', () => {
    expect(findUnsubscribe('', [{ href: 'https://x.com/u?id=1', text: 'Unsubscribe' }])).toBe('https://x.com/u?id=1');
    expect(findUnsubscribe('', [{ href: 'javascript:alert(1)', text: 'Unsubscribe' }])).toBeUndefined();
    expect(findUnsubscribe('Stop: https://x.com/unsubscribe/abc')).toBe('https://x.com/unsubscribe/abc');
  });
});

describe('buildIcs', () => {
  it('writes UTC times and escapes text', () => {
    const ics = buildIcs(
      { title: 'Crit; v2, final', start: new Date(Date.UTC(2025, 11, 17, 14)), end: new Date(Date.UTC(2025, 11, 17, 15)) },
      'm1',
      new Date(Date.UTC(2025, 11, 10)),
    );
    expect(ics).toContain('DTSTART:20251217T140000Z\r\n');
    expect(ics).toContain('SUMMARY:Crit\\; v2\\, final\r\n');
  });
});
