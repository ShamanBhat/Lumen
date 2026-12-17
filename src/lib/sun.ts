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

export function skyAt(now = new Date()): Sky {
  const where = locate(Intl.DateTimeFormat().resolvedOptions().timeZone ?? '');
  return sky(now.getHours() * 60 + now.getMinutes(), sunTimes(now, where));
}
