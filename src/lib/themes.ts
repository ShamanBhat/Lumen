export type PaletteId = 'aurora' | 'daylight' | 'ocean' | 'sunset' | 'forest' | 'graphite' | 'neon';

/** `dynamic` themes change on their own and pick light or dark themselves. */
export const PALETTES: { id: PaletteId; name: string; blurb: string; dynamic?: boolean }[] = [
  { id: 'aurora', name: 'Aurora', blurb: 'Pastel mesh, violet accent' },
  { id: 'daylight', name: 'Daylight', blurb: 'Follows the sun through the day', dynamic: true },
  { id: 'ocean', name: 'Ocean', blurb: 'Aqua and deep sea blues' },
  { id: 'sunset', name: 'Sunset', blurb: 'Peach, coral and plum' },
  { id: 'forest', name: 'Forest', blurb: 'Mint, sage and pine' },
  { id: 'graphite', name: 'Graphite', blurb: 'Quiet neutral greys' },
  { id: 'neon', name: 'Neon', blurb: 'Hot pink and electric cyan' },
];

/** Preset accent ids map to `[data-accent]` rules in index.css; swatch is for the picker UI only. */
export const ACCENTS: { id: string; name: string; swatch: string }[] = [
  { id: 'violet', name: 'Violet', swatch: '#6b4dff' },
  { id: 'blue', name: 'Blue', swatch: '#2f6fed' },
  { id: 'teal', name: 'Teal', swatch: '#0d9488' },
  { id: 'green', name: 'Green', swatch: '#16a34a' },
  { id: 'amber', name: 'Amber', swatch: '#d97706' },
  { id: 'coral', name: 'Coral', swatch: '#ef5a4c' },
  { id: 'pink', name: 'Pink', swatch: '#db2777' },
  { id: 'graphite', name: 'Graphite', swatch: '#3f4451' },
];

export const isHexColor = (v: string) => /^#[0-9a-f]{6}$/i.test(v);

/** Picks black or white text for a hex background using WCAG relative luminance. */
export function readableOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? '#111111' : '#ffffff';
}
