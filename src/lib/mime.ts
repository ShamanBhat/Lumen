import { utf8ToB64 } from './encoding';
import type { Address, Draft } from './types';

// Strip CR/LF so user input can never inject extra MIME headers.
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
const isPrintableAscii = (s: string) => /^[\x20-\x7e]*$/.test(s);

export function encodeHeader(value: string): string {
  const v = oneLine(value);
  return isPrintableAscii(v) ? v : `=?UTF-8?B?${utf8ToB64(v)}?=`;
}

export function formatAddress(a: Address): string {
  const email = oneLine(a.email).replace(/[<>,"\s]/g, '');
  const name = a.name ? oneLine(a.name) : '';
  if (!name) return email;
  const encoded = isPrintableAscii(name) ? `"${name.replace(/["\\]/g, '')}"` : encodeHeader(name);
  return `${encoded} <${email}>`;
}

const wrap76 = (s: string) => (s.match(/.{1,76}/g) ?? ['']).join('\r\n');

export function buildMime(d: Draft, from: Address, opts: { boundarySeed?: string; date?: Date } = {}): string {
  const seed = opts.boundarySeed ?? crypto.randomUUID().replace(/-/g, '');
  const alt = `alt_${seed}`;
  const mixed = `mix_${seed}`;

  const headers = [`From: ${formatAddress(from)}`, `To: ${d.to.map(formatAddress).join(', ')}`];
  if (d.cc.length) headers.push(`Cc: ${d.cc.map(formatAddress).join(', ')}`);
  if (d.bcc.length) headers.push(`Bcc: ${d.bcc.map(formatAddress).join(', ')}`);
  headers.push(
    `Subject: ${encodeHeader(d.subject)}`,
    `Date: ${(opts.date ?? new Date()).toUTCString()}`,
    'MIME-Version: 1.0',
  );
  const ref = d.replyTo;
  if (ref?.headerMessageId) {
    const id = oneLine(ref.headerMessageId);
    headers.push(`In-Reply-To: ${id}`, `References: ${oneLine(`${ref.references ?? ''} ${id}`)}`);
  }

  const alternative = [
    `--${alt}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(utf8ToB64(d.text)),
    `--${alt}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(utf8ToB64(d.html)),
    `--${alt}--`,
  ].join('\r\n');

  if (!d.attachments.length) {
    return [...headers, `Content-Type: multipart/alternative; boundary="${alt}"`, '', alternative, ''].join('\r\n');
  }

  const parts = d.attachments.map((a) => {
    const name = encodeHeader(a.filename).replace(/"/g, '');
    const type = oneLine(a.mimeType).replace(/[;"]/g, '') || 'application/octet-stream';
    return [
      `--${mixed}`,
      `Content-Type: ${type}; name="${name}"`,
      `Content-Disposition: attachment; filename="${name}"`,
      'Content-Transfer-Encoding: base64',
      '',
      wrap76(a.base64),
    ].join('\r\n');
  });

  return [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${mixed}"`,
    '',
    `--${mixed}`,
    `Content-Type: multipart/alternative; boundary="${alt}"`,
    '',
    alternative,
    ...parts,
    `--${mixed}--`,
    '',
  ].join('\r\n');
}
