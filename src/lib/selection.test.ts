import { describe, expect, it } from 'vitest';
import { addRange, rangeSelect, toggleId } from './selection';

const ids = ['a', 'b', 'c', 'd', 'e'];

describe('rangeSelect', () => {
  it('selects forward and backward ranges inclusively', () => {
    expect(rangeSelect(ids, 'b', 'd')).toEqual(['b', 'c', 'd']);
    expect(rangeSelect(ids, 'd', 'b')).toEqual(['b', 'c', 'd']);
  });
  it('falls back to the target without a usable anchor', () => {
    expect(rangeSelect(ids, null, 'c')).toEqual(['c']);
    expect(rangeSelect(ids, 'zz', 'c')).toEqual(['c']);
    expect(rangeSelect(ids, 'a', 'zz')).toEqual([]);
  });
});

describe('toggleId / addRange', () => {
  it('toggles membership', () => {
    expect(toggleId(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleId(['a', 'b'], 'a')).toEqual(['b']);
  });
  it('merges ranges without duplicates', () => {
    expect(addRange(['a', 'c'], ['b', 'c', 'd'])).toEqual(['a', 'c', 'b', 'd']);
  });
});
