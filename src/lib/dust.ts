import { animate, cubicBezier } from 'motion/react';
import { EASE } from '@/lib/motion';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DURATION = 1.3;
const EASE_FN = cubicBezier(...EASE);
let seq = 0;
let dustingTimer: ReturnType<typeof setTimeout> | undefined;
let layer: HTMLDivElement | null = null;

function getLayer() {
  if (!layer?.isConnected) {
    layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    // Below the composer (z-40) and dialogs so dust never draws over them.
    Object.assign(layer.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '30', overflow: 'hidden' });
    document.body.appendChild(layer);
  }
  return layer;
}

function svgEl(name: string, attrs: Record<string, string>) {
  const el = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

const seed = () => String(Math.floor(Math.random() * 1000));

// Punches the snapshot into separate specks (noise alpha threshold), then scatters them with coarser noise.
function dustFilter(id: string) {
  const svg = svgEl('svg', { width: '0', height: '0' });
  svg.style.position = 'absolute';
  const filter = svgEl('filter', { id, x: '-50%', y: '-50%', width: '200%', height: '200%', 'color-interpolation-filters': 'sRGB' });
  const grain = svgEl('feComponentTransfer', { in: 'grainNoise', result: 'specks' });
  const threshold = svgEl('feFuncA', { type: 'discrete', tableValues: '0 1' });
  grain.append(threshold);
  const displace = svgEl('feDisplacementMap', { in: 'grains', in2: 'scatter', scale: '0', xChannelSelector: 'R', yChannelSelector: 'G' });
  filter.append(
    svgEl('feTurbulence', { type: 'fractalNoise', baseFrequency: '0.3', numOctaves: '1', seed: seed(), result: 'grainNoise' }),
    grain,
    svgEl('feComposite', { in: 'SourceGraphic', in2: 'specks', operator: 'in', result: 'grains' }),
    svgEl('feTurbulence', { type: 'fractalNoise', baseFrequency: '0.12', numOctaves: '2', seed: seed(), result: 'scatter' }),
    displace,
  );
  svg.append(filter);
  return { svg, displace, threshold };
}

function setMask(el: HTMLElement, mask: string) {
  el.style.setProperty('mask-image', mask);
  el.style.setProperty('-webkit-mask-image', mask);
}

// The part of el not cut off by scrolling ancestors (e.g. a long message in the reader).
function clipRect(el: HTMLElement) {
  let { left, top, right, bottom } = el.getBoundingClientRect();
  right = Math.min(right, innerWidth);
  bottom = Math.min(bottom, innerHeight);
  left = Math.max(left, 0);
  top = Math.max(top, 0);
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
    const b = p.getBoundingClientRect();
    left = Math.max(left, b.left);
    top = Math.max(top, b.top);
    right = Math.min(right, b.right);
    bottom = Math.min(bottom, b.bottom);
  }
  return right > left && bottom > top ? { left, top, right, bottom } : null;
}

// Only dust what the user can actually see, e.g. not a board card hidden under the reader sheet.
function isVisible(el: HTMLElement, c: { left: number; top: number; right: number; bottom: number }) {
  const hit = document.elementFromPoint((c.left + c.right) / 2, (c.top + c.bottom) / 2);
  return !!hit && el.contains(hit);
}

/** Dissolves a snapshot of the thread's visible row/card into drifting dust; the real element is removed as usual. */
export function dustOut(threadId: string) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const root = document.documentElement;
  // Rows wait before closing the gap so the dust isn't drawn over the next row.
  root.dataset.dusting = '';
  clearTimeout(dustingTimer);
  dustingTimer = setTimeout(() => delete root.dataset.dusting, DURATION * 1000);
  const targets = document.querySelectorAll<HTMLElement>(`[data-thread-id="${CSS.escape(threadId)}"]`);
  for (const el of targets) {
    const c = clipRect(el);
    if (!c || !isVisible(el, c)) continue;
    const r = el.getBoundingClientRect();
    const id = `lumen-dust-${++seq}`;
    const { svg, displace, threshold } = dustFilter(id);
    const clone = el.cloneNode(true) as HTMLElement;
    clone.removeAttribute('data-thread-id');
    clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    // Cloned iframes reload, so skip their reveal animation to show the body as it was.
    clone.querySelectorAll('iframe[srcdoc]').forEach((f) => {
      const doc = f.getAttribute('srcdoc') ?? '';
      f.setAttribute('srcdoc', doc.replace('</head>', '<style>*{animation:none!important;transition:none!important}</style></head>'));
    });
    Object.assign(clone.style, {
      position: 'absolute',
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
      margin: '0',
      transform: 'none',
      transition: 'none',
      clipPath: `inset(${c.top - r.top}px ${r.right - c.right}px ${r.bottom - c.bottom}px ${c.left - r.left}px)`,
    });
    // Intact part ahead of the sweep front; the dust copy shows what's behind it.
    const dust = clone.cloneNode(true) as HTMLElement;
    Object.assign(dust.style, { filter: `url(#${id})`, willChange: 'transform, opacity' });
    getLayer().append(svg, dust, clone);
    animate(0, 1, {
      duration: DURATION,
      ease: 'linear',
      onUpdate: (t) => {
        const p = EASE_FN(t);
        const front = p * 150 - 25;
        setMask(clone, `linear-gradient(100deg, transparent ${front - 6}%, #000 ${front + 6}%)`);
        setMask(dust, `linear-gradient(100deg, #000 ${front - 6}%, transparent ${front + 6}%)`);
        // Noise alpha clusters around 0.5, so raising the cutoff from 0.42 to 0.62 thins the specks out.
        const cut = Math.round((0.42 + t * 0.2) * 50);
        threshold.setAttribute('tableValues', [...Array(50)].map((_, i) => (i >= cut ? 1 : 0)).join(' '));
        displace.setAttribute('scale', String(20 + t * 120));
        dust.style.opacity = String(1 - t ** 1.5);
        dust.style.transform = `translate(${t * 50}px, ${-t * 30}px)`;
      },
      onComplete: () => {
        clone.remove();
        dust.remove();
        svg.remove();
      },
    });
  }
}
