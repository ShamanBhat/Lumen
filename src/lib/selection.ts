/** Ids between `anchor` and `target` (inclusive) in list order; just `target` if the anchor isn't listed. */
export function rangeSelect(ids: string[], anchor: string | null, target: string): string[] {
  const a = anchor ? ids.indexOf(anchor) : -1;
  const b = ids.indexOf(target);
  if (b < 0) return [];
  if (a < 0) return [target];
  return ids.slice(Math.min(a, b), Math.max(a, b) + 1);
}

/** Toggles `id` in the selection, keeping order stable. */
export function toggleId(selected: string[], id: string): string[] {
  return selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
}

/** Merges a shift-click range into an existing selection without duplicates. */
export function addRange(selected: string[], range: string[]): string[] {
  const seen = new Set(selected);
  return [...selected, ...range.filter((id) => !seen.has(id))];
}
