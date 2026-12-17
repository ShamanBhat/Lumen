import { describe, expect, it } from 'vitest';
import { locate, sky, sunTimes } from './sun';

const hours = (t: { sunrise: number; sunset: number }) => (t.sunset - t.sunrise) / 60;

describe('sunTimes', () => {
  it('gives about 12 hours of daylight at the equinox', () => {
    expect(hours(sunTimes(new Date(2026, 2, 20), { lat: 0, lon: 0 }, 0, 0))).toBeCloseTo(12.1, 0);
  });

  it('follows the seasons and hemispheres', () => {
    const june = new Date(2026, 5, 21);
    expect(hours(sunTimes(june, locate('Europe/Berlin'), 120, 60))).toBeCloseTo(16.8, 0);
    expect(hours(sunTimes(june, locate('Australia/Sydney'), 600, 600))).toBeCloseTo(9.9, 0);
  });

  it('places solar noon by longitude and daylight saving time', () => {
    const t = sunTimes(new Date(2026, 5, 21), locate('Europe/Berlin'), 120, 60);
    expect((t.sunrise + t.sunset) / 2 / 60).toBeCloseTo(13.1, 0);
  });

  it('handles polar day and night', () => {
    expect(hours(sunTimes(new Date(2026, 5, 21), { lat: 78 }, 60, 60))).toBe(24);
    expect(hours(sunTimes(new Date(2026, 11, 21), { lat: 78 }, 60, 60))).toBe(0);
  });
});

describe('sky', () => {
  const times = { sunrise: 6 * 60, sunset: 20 * 60 };

  it('classifies the phases', () => {
    expect(sky(6 * 60 + 20, times).phase).toBe('dawn');
    expect(sky(13 * 60, times)).toEqual({ phase: 'day', body: 'sun', progress: 0.5 });
    expect(sky(19 * 60 + 30, times).phase).toBe('dusk');
    expect(sky(23 * 60, times).phase).toBe('night');
  });

  it('moves the moon across the night, wrapping past midnight', () => {
    expect(sky(2 * 60, times)).toEqual({ phase: 'night', body: 'moon', progress: 0.6 });
    expect(sky(21 * 60, times).progress).toBeCloseTo(0.1);
  });

  it('falls back to a region latitude for unknown zones', () => {
    expect(locate('Europe/Ljubljana')).toEqual({ lat: 50 });
    expect(locate('Nowhere')).toEqual({ lat: 45 });
  });
});
