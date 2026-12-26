import { describe, expect, it } from 'vitest';
import { isLoopback, splitLines } from './ollama';

describe('isLoopback', () => {
  it('accepts local addresses', () => {
    expect(isLoopback('http://localhost:11434')).toBe(true);
    expect(isLoopback('http://127.0.0.1:11434/')).toBe(true);
    expect(isLoopback('http://[::1]:11434')).toBe(true);
  });

  it('rejects remote hosts, lookalikes and other schemes', () => {
    expect(isLoopback('http://example.com:11434')).toBe(false);
    expect(isLoopback('http://localhost.evil.com')).toBe(false);
    expect(isLoopback('http://localhost@evil.com')).toBe(false);
    expect(isLoopback('http://192.168.1.10:11434')).toBe(false);
    expect(isLoopback('file://localhost/etc')).toBe(false);
    expect(isLoopback('not a url')).toBe(false);
  });
});

describe('splitLines', () => {
  it('keeps the unfinished line for the next chunk', () => {
    const a = splitLines('{"a":1}\n{"b":');
    expect(a).toEqual({ lines: ['{"a":1}'], rest: '{"b":' });
    const b = splitLines(a.rest + '2}\n\n');
    expect(b).toEqual({ lines: ['{"b":2}'], rest: '' });
  });
});
