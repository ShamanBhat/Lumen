export type SkyPhase = 'dawn' | 'day' | 'dusk' | 'night';

export interface SunTimes {
  /** Minutes after local midnight. */
  sunrise: number;
  sunset: number;
}

export interface Sky {
  phase: SkyPhase;
  body: 'sun' | 'moon';
  /** 0 at the left horizon (rise), 1 at the right horizon (set). */
  progress: number;
}

const TWILIGHT_MIN = 45;
const DAY_MIN = 1440;

// Rough [lat, lon] for common zones; anything else falls back by region.
const ZONES: Record<string, [number, number]> = {
  'Europe/London': [51.5, -0.1],
  'Europe/Dublin': [53.35, -6.3],
  'Europe/Lisbon': [38.7, -9.1],
  'Europe/Madrid': [40.4, -3.7],
  'Europe/Paris': [48.9, 2.35],
  'Europe/Amsterdam': [52.4, 4.9],
  'Europe/Brussels': [50.85, 4.35],
  'Europe/Zurich': [47.4, 8.5],
  'Europe/Berlin': [52.5, 13.4],
  'Europe/Rome': [41.9, 12.5],
  'Europe/Vienna': [48.2, 16.4],
  'Europe/Prague': [50.1, 14.4],
  'Europe/Warsaw': [52.2, 21],
  'Europe/Copenhagen': [55.7, 12.6],
  'Europe/Stockholm': [59.3, 18.1],
  'Europe/Oslo': [59.9, 10.75],
  'Europe/Helsinki': [60.2, 24.9],
  'Europe/Athens': [37.98, 23.7],
  'Europe/Istanbul': [41, 29],
  'Europe/Moscow': [55.75, 37.6],
  'America/New_York': [40.7, -74],
  'America/Toronto': [43.65, -79.4],
  'America/Chicago': [41.9, -87.6],
  'America/Denver': [39.7, -105],
  'America/Phoenix': [33.45, -112.1],
  'America/Los_Angeles': [34.05, -118.25],
  'America/Vancouver': [49.3, -123.1],
  'America/Anchorage': [61.2, -149.9],
  'America/Mexico_City': [19.4, -99.1],
  'America/Bogota': [4.7, -74.1],
  'America/Lima': [-12.05, -77],
  'America/Sao_Paulo': [-23.55, -46.6],
  'America/Argentina/Buenos_Aires': [-34.6, -58.4],
  'America/Santiago': [-33.45, -70.65],
  'Asia/Dubai': [25.2, 55.3],
  'Asia/Kolkata': [28.6, 77.2],
  'Asia/Calcutta': [28.6, 77.2],
  'Asia/Bangkok': [13.75, 100.5],
  'Asia/Jakarta': [-6.2, 106.8],
  'Asia/Singapore': [1.35, 103.8],
  'Asia/Hong_Kong': [22.3, 114.2],
  'Asia/Shanghai': [31.2, 121.5],
  'Asia/Seoul': [37.55, 127],
  'Asia/Tokyo': [35.7, 139.7],
  'Australia/Perth': [-31.95, 115.9],
  'Australia/Brisbane': [-27.5, 153],
  'Australia/Sydney': [-33.9, 151.2],
  'Australia/Melbourne': [-37.8, 145],
  'Pacific/Auckland': [-36.85, 174.75],
  'Africa/Cairo': [30, 31.2],
  'Africa/Lagos': [6.5, 3.4],
  'Africa/Nairobi': [-1.3, 36.8],
  'Africa/Johannesburg': [-26.2, 28],
};

const REGION_LAT: Record<string, number> = {
  Europe: 50,
  America: 38,
  Asia: 30,
  Africa: 5,
  Australia: -30,
  Pacific: -20,
  Indian: -10,
  Atlantic: 40,
  Antarctica: -75,
};

/** Latitude, and longitude when known, guessed from an IANA time zone. */
export function locate(timeZone: string): { lat: number; lon?: number } {
  const known = ZONES[timeZone];
  if (known) return { lat: known[0], lon: known[1] };
  return { lat: REGION_LAT[timeZone.split('/')[0]] ?? 45 };
}

const rad = (deg: number) => (deg * Math.PI) / 180;

function dayOfYear(date: Date) {
  return Math.floor(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 86_400_000,
  );
}

/** Standard (non-DST) UTC offset in minutes for the runtime's zone. */
function standardOffset(date: Date) {
  const jan = new Date(date.getFullYear(), 0, 1).getTimezoneOffset();
  const jul = new Date(date.getFullYear(), 6, 1).getTimezoneOffset();
  return -Math.max(jan, jul);
}

/**
 * Approximate local sunrise/sunset. `offset` is the UTC offset in minutes that applies on `date`;
 * without a longitude the zone's standard meridian is assumed.
 */
export function sunTimes(
  date: Date,
  where: { lat: number; lon?: number },
  offset = -date.getTimezoneOffset(),
  stdOffset = standardOffset(date),
): SunTimes {
  const n = dayOfYear(date);
  const b = (2 * Math.PI * (n - 81)) / 364;
  const equationOfTime = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const lon = where.lon ?? stdOffset / 4;
  const noon = 720 + offset - lon * 4 - equationOfTime;
  const decl = rad(-23.44) * Math.cos((2 * Math.PI * (n + 10)) / 365);
  // Includes refraction and the sun's radius (-0.83°).
  const cos = (Math.sin(rad(-0.83)) - Math.sin(rad(where.lat)) * Math.sin(decl)) / (Math.cos(rad(where.lat)) * Math.cos(decl));
  if (cos <= -1) return { sunrise: noon - DAY_MIN / 2, sunset: noon + DAY_MIN / 2 };
  if (cos >= 1) return { sunrise: noon, sunset: noon };
  const half = ((Math.acos(cos) * 180) / Math.PI) * 4;
  return { sunrise: noon - half, sunset: noon + half };
}

export function sky(minutes: number, { sunrise, sunset }: SunTimes): Sky {
  const phase: SkyPhase =
    Math.abs(minutes - sunrise) <= TWILIGHT_MIN
      ? 'dawn'
      : Math.abs(minutes - sunset) <= TWILIGHT_MIN
        ? 'dusk'
        : minutes > sunrise && minutes < sunset
          ? 'day'
          : 'night';
  if (sunset > sunrise && minutes >= sunrise && minutes <= sunset) {
    return { phase, body: 'sun', progress: (minutes - sunrise) / (sunset - sunrise) };
  }
  const night = DAY_MIN - (sunset - sunrise);
  return { phase, body: 'moon', progress: ((((minutes - sunset) % DAY_MIN) + DAY_MIN) % DAY_MIN) / night };
}

export function skyAt(now = new Date()): LiveSky {
  const where = locate(Intl.DateTimeFormat().resolvedOptions().timeZone ?? '');
  const minutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const times = sunTimes(now, where);
  return { ...sky(minutes, times), paint: skyPaint(minutes, times) };
}

export interface SkyPaint {
  top: string;
  mid: string;
  bottom: string;
  /** Percent position of the middle gradient stop. */
  midStop: number;
  glow: string;
  /** Percent position of the horizon glow. */
  glowX: number;
  stars: number;
  accent: string;
  accentFg: string;
}

export interface LiveSky extends Sky {
  paint: SkyPaint;
}

type Key = Omit<SkyPaint, 'accentFg'> & { at: number };
type Stops = Omit<Key, 'at'>;

const k = (
  top: string,
  mid: string,
  bottom: string,
  glow: string,
  glowX: number,
  accent: string,
  stars = 0,
  midStop = 55,
): Stops => ({
  top,
  mid,
  bottom,
  midStop,
  glow,
  glowX,
  stars,
  accent,
});

const DAY = k('#8fd0ff', '#c4e7ff', '#eef9ff', '#ffffff', 50, '#1f7ae0', 0, 45);
const NIGHT = k('#05071a', '#0b1130', '#18204a', '#18204a00', 50, '#8b8cff', 1);

// [minutes after the start (sunrise/sunset), or before the end when `end`, stops]
const LIGHT: [number, boolean, Stops][] = [
  [0, false, k('#6f73c0', '#c48aa6', '#f0a878', '#ffb07a', 8, '#c2410c')],
  [25, false, k('#cfd8ff', '#ffd9e0', '#ffd2a8', '#ffc890', 10, '#b86e00')],
  [60, false, k('#a9d4ff', '#e4ecf6', '#fff0dc', '#fff1d6', 30, '#1f6fd0', 0, 50)],
  [120, false, DAY],
  [120, true, DAY],
  [60, true, k('#9cc4f2', '#ffe2b8', '#ffd08a', '#ffd27a', 85, '#c46a00')],
  [25, true, k('#8f80e0', '#f59bb0', '#ffc38a', '#ffb27a', 90, '#e5534b')],
  [0, true, k('#5a4aa8', '#b8607f', '#e0855a', '#e9875e', 92, '#c2364f')],
];
const DARK: [number, boolean, Stops][] = [
  [0, false, k('#4a3c94', '#a35274', '#d47a52', '#dd7a55', 92, '#ff9a85')],
  [20, false, k('#1a1440', '#5b1f4f', '#a3423a', '#c2523f', 90, '#ff8a7a', 0.1)],
  [45, false, k('#0f1238', '#2a1f55', '#4a2f5c', '#5a3a6a', 85, '#a99bff', 0.5)],
  [75, false, NIGHT],
  [80, true, NIGHT],
  [50, true, k('#0e1440', '#252a5e', '#4a3a6e', '#6a4a78', 10, '#b49cff', 0.5)],
  [25, true, k('#1b1c4a', '#5a2f5e', '#a8573a', '#c46a3c', 10, '#fbbf24', 0.1)],
  [0, true, k('#4c4e96', '#a0698e', '#e08f62', '#f0a070', 8, '#ffb366')],
];

// Short days or nights squeeze the ramps proportionally.
function place(keys: [number, boolean, Stops][], span: number): Key[] {
  const ramps = keys.reduce((max, [at]) => Math.max(max, at), 0) * 2;
  const f = span < ramps ? span / ramps : 1;
  return keys.map(([at, end, stops]) => ({ ...stops, at: end ? span - at * f : at * f }));
}

const rgba = (hex: string) => {
  const n = hex.slice(1);
  return [0, 2, 4, 6].map((i) => (i < n.length ? parseInt(n.slice(i, i + 2), 16) : 255));
};

function mixHex(a: string, b: string, t: number): string {
  const ca = rgba(a);
  const cb = rgba(b);
  const out = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  const alpha = a.length > 7 || b.length > 7;
  return `#${(alpha ? out : out.slice(0, 3)).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Wallpaper colors that glide through the day; light and dark meet at a shared mid-tone at sunrise/sunset. */
export function skyPaint(minutes: number, { sunrise, sunset }: SunTimes): SkyPaint {
  const up = sunset > sunrise && minutes >= sunrise && minutes <= sunset;
  const span = up ? sunset - sunrise : DAY_MIN - Math.max(0, sunset - sunrise);
  const x = up ? minutes - sunrise : (((minutes - sunset) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  const keys = place(up ? LIGHT : DARK, span);
  let i = keys.findIndex((key) => key.at > x) - 1;
  if (i < 0) i = x <= keys[0].at ? 0 : keys.length - 2;
  const a = keys[i];
  const b = keys[i + 1];
  const raw = b.at > a.at ? Math.min(1, Math.max(0, (x - a.at) / (b.at - a.at))) : 1;
  const t = raw * raw * (3 - 2 * raw);
  return {
    top: mixHex(a.top, b.top, t),
    mid: mixHex(a.mid, b.mid, t),
    bottom: mixHex(a.bottom, b.bottom, t),
    midStop: lerp(a.midStop, b.midStop, t),
    glow: mixHex(a.glow, b.glow, t),
    glowX: lerp(a.glowX, b.glowX, t),
    stars: lerp(a.stars, b.stars, t),
    accent: mixHex(a.accent, b.accent, t),
    accentFg: up ? '#ffffff' : '#140c26',
  };
}
