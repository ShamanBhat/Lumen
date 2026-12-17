import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createPortal } from 'react-dom';
import { fade } from '@/lib/motion';
import type { Sky } from '@/lib/sun';

const SUN: Record<Sky['phase'], { core: string; glow: string; halo: string }> = {
  dawn: { core: '#ffc070', glow: 'rgb(255 140 60 / 0.7)', halo: 'rgb(255 150 80 / 0.3)' },
  day: { core: '#ffe27a', glow: 'rgb(255 205 70 / 0.75)', halo: 'rgb(255 225 120 / 0.35)' },
  dusk: { core: '#ffa070', glow: 'rgb(255 100 70 / 0.7)', halo: 'rgb(255 110 80 / 0.3)' },
  night: { core: '#ffc070', glow: 'rgb(255 140 60 / 0.5)', halo: 'rgb(255 150 80 / 0.2)' },
};

const MOON = {
  background: 'radial-gradient(circle at 40% 38%, #fbfaff 0%, #e4e2f5 60%, #c9c6e6 100%)',
  boxShadow:
    'inset -16px -6px 0 rgb(90 96 150 / 0.35), 0 0 50px 14px rgb(210 215 255 / 0.35), 0 0 160px 70px rgb(170 180 255 / 0.12)',
};

/** Sun or moon drifting along an arc behind the glass panes (Daylight palette). */
export function SkyOrb({ sky }: { sky: Sky | null }) {
  const reduce = useReducedMotion();
  return createPortal(
    <AnimatePresence>
      {sky && (
        <motion.div
          key={sky.body}
          aria-hidden
          className="pointer-events-none fixed inset-0 overflow-hidden"
          style={{ zIndex: -1 }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fade(1.2)}
        >
          <Orb sky={sky} still={!!reduce} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function Orb({ sky, still }: { sky: Sky; still: boolean }) {
  const p = Math.min(1, Math.max(0, sky.progress));
  const arc = Math.sin(Math.PI * p);
  const sun = sky.body === 'sun';
  const tone = SUN[sky.phase];
  const size = sun ? 140 : 90;
  return (
    <div
      className="absolute rounded-full"
      style={{
        left: `${6 + p * 88}%`,
        top: `${88 - arc * 70}%`,
        width: size,
        height: size,
        translate: '-50% -50%',
        // Sinks into the horizon near rise and set.
        opacity: Math.min(1, arc * 4 + 0.15),
        // Position ticks once a minute, so glide across the whole minute.
        transition: still ? 'none' : 'left 60s linear, top 60s linear, opacity 60s linear, background 2s, box-shadow 2s',
        ...(sun
          ? {
              background: `radial-gradient(circle, #fffdf2 0%, ${tone.core} 55%)`,
              boxShadow: `0 0 60px 20px ${tone.glow}, 0 0 220px 110px ${tone.halo}`,
            }
          : MOON),
      }}
    />
  );
}
