import { describe, expect, it } from 'vitest';
import { locate, sky, skyPaint, sunTimes } from './sun';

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

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const dist = (a: string, b: string) => Math.max(...rgb(a).map((v, i) => Math.abs(v - rgb(b)[i])));

describe('skyPaint', () => {
  const times = { sunrise: 6 * 60, sunset: 20 * 60 };

  it('hits the day and night keyframes', () => {
    expect(skyPaint(13 * 60, times)).toMatchObject({ top: '#8fd0ff', bottom: '#eef9ff', stars: 0, accent: '#1f7ae0' });
    expect(skyPaint(0, times)).toMatchObject({ top: '#05071a', bottom: '#18204a', stars: 1, accent: '#8b8cff' });
    expect(skyPaint(20 * 60 - 60, times).top).toBe('#9cc4f2');
  });

  it('meets at a shared mid-tone when light and dark hand over', () => {
    const lightDusk = skyPaint(20 * 60, times);
    const darkDusk = skyPaint(20 * 60 + 0.01, times);
    expect(lightDusk.accentFg).toBe('#ffffff');
    expect(darkDusk.accentFg).not.toBe('#ffffff');
    expect(dist(lightDusk.top, darkDusk.top)).toBeLessThan(40);
    expect(dist(lightDusk.bottom, darkDusk.bottom)).toBeLessThan(40);
    expect(dist(skyPaint(6 * 60 - 0.01, times).mid, skyPaint(6 * 60, times).mid)).toBeLessThan(40);
  });

  it('changes only a little from one minute to the next', () => {
    for (let m = 0; m < 1440; m++) {
      if (m === 6 * 60 || m === 20 * 60 + 1) continue;
      const a = skyPaint(m - 1, times);
      const b = skyPaint(m, times);
      expect(dist(a.top, b.top)).toBeLessThanOrEqual(8);
      expect(Math.abs(a.stars - b.stars)).toBeLessThan(0.05);
    }
  });

  it('fades the stars in after sunset', () => {
    expect(skyPaint(20 * 60 + 1, times).stars).toBeLessThan(0.01);
    expect(skyPaint(20 * 60 + 45, times).stars).toBe(0.5);
  });

  it('squeezes the ramps into short days and handles polar night', () => {
    const short = { sunrise: 11 * 60, sunset: 13 * 60 };
    expect(skyPaint(12 * 60, short).top).toBe('#8fd0ff');
    const polar = { sunrise: 12 * 60, sunset: 12 * 60 };
    expect(skyPaint(0, polar)).toMatchObject({ top: '#05071a', stars: 1 });
  });
});
