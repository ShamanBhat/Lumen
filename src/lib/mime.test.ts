import { describe, expect, it } from 'vitest';
import { b64ToBytes } from './encoding';
import { buildMime, encodeHeader, formatAddress } from './mime';
import type { Draft } from './types';

const draft = (over: Partial<Draft> = {}): Draft => ({
  accountId: 'a',
  to: [{ name: 'Ada', email: 'ada@example.com' }],
  cc: [],
  bcc: [],
  subject: 'Hello',
  html: '<p>Hi</p>',
  text: 'Hi',
  attachments: [],
  ...over,
});

const decodeBase64Section = (mime: string, contentType: string) => {
  const start = mime.indexOf(`Content-Type: ${contentType}`);
  const body = mime.slice(start).split('\r\n\r\n')[1].split('\r\n--')[0];
  return new TextDecoder().decode(b64ToBytes(body.replace(/\r\n/g, '')));
};

describe('encodeHeader', () => {
  it('leaves ASCII alone and B-encodes unicode', () => {
    expect(encodeHeader('Hello')).toBe('Hello');
    expect(encodeHeader('Grüße')).toMatch(/^=\?UTF-8\?B\?.+\?=$/);
  });

  it('strips CR/LF to prevent header injection', () => {
    expect(encodeHeader('Hi\r\nBcc: evil@x.com')).toBe('Hi Bcc: evil@x.com');
  });
});

describe('formatAddress', () => {
  it('quotes names and sanitizes emails', () => {
    expect(formatAddress({ name: 'Ada "L"', email: 'ada@example.com' })).toBe('"Ada L" <ada@example.com>');
    expect(formatAddress({ email: 'a@b.com>\r\nBcc: x@y.z' })).toBe('a@b.comBcc:x@y.z');
  });
});

describe('buildMime', () => {
  it('builds a multipart/alternative message with UTF-8 bodies', () => {
    const mime = buildMime(draft({ text: 'Grüße 👋', html: '<p>Grüße 👋</p>' }), { email: 'me@example.com' }, { boundarySeed: 'x' });
    expect(mime).toContain('Content-Type: multipart/alternative; boundary="alt_x"');
    expect(decodeBase64Section(mime, 'text/plain')).toBe('Grüße 👋');
    expect(decodeBase64Section(mime, 'text/html')).toBe('<p>Grüße 👋</p>');
  });

  it('never produces injected header lines from the subject', () => {
    const mime = buildMime(draft({ subject: 'Hi\r\nBcc: evil@x.com' }), { email: 'me@example.com' });
    expect(mime.split('\r\n').some((l) => l.startsWith('Bcc:'))).toBe(false);
  });

  it('adds threading headers for replies', () => {
    const mime = buildMime(
      draft({ replyTo: { threadRemoteId: 't', messageRemoteId: 'm', headerMessageId: '<2@x>', references: '<1@x>' } }),
      { email: 'me@example.com' },
    );
    expect(mime).toContain('In-Reply-To: <2@x>');
    expect(mime).toContain('References: <1@x> <2@x>');
  });

  it('wraps attachments in multipart/mixed', () => {
    const mime = buildMime(
      draft({ attachments: [{ filename: 'a.txt', mimeType: 'text/plain', base64: 'aGk=' }] }),
      { email: 'me@example.com' },
      { boundarySeed: 'y' },
    );
    expect(mime).toContain('Content-Type: multipart/mixed; boundary="mix_y"');
    expect(mime).toContain('Content-Disposition: attachment; filename="a.txt"');
    expect(mime.trimEnd().endsWith('--mix_y--')).toBe(true);
  });
});
