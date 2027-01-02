'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Pause, Play } from 'lucide-react';
import { formatDisclosedCompensation } from '@/lib/compensation';
import { useEffectiveCurrency } from '@/context/CurrencyContext';
import type { DisplayCurrency } from '@/lib/currency';
import { createEarth, type EarthRenderer } from './earthShader';
import { COUNTRY_PLACES, OPENING_LON, ORIGIN_BY_CURRENCY, cameraTilt, type LatLon } from './places';
import styles from './OrbitGlobe.module.css';

export interface OrbitPin {
  id: string;
  title: string;
  company: string;
  place: string;
  at: LatLon;
  pay: Parameters<typeof formatDisclosedCompensation>[0];
}

interface OrbitGlobeProps {
  pins: OrbitPin[];
  displayCurrency: DisplayCurrency;
  ratesToInr: Record<string, number>;
}

type Vec3 = [number, number, number];

const RAD = Math.PI / 180;
const HUBS = Object.values(COUNTRY_PLACES).map(p => p.at);
const TRAIL_STEPS = 48;
const IDLE_SPIN = 0.045; // radians per second

const toVec = ([lat, lon]: LatLon): Vec3 => [
  Math.cos(lat * RAD) * Math.sin(lon * RAD),
  Math.sin(lat * RAD),
  Math.cos(lat * RAD) * Math.cos(lon * RAD)
];

/** Great-circle path between two places, lifted off the surface in proportion to its length. */
function buildTrail(from: LatLon, to: LatLon): Vec3[] | null {
  const a = toVec(from);
  const b = toVec(to);
  const angle = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  if (angle < 0.02) return null;
  return Array.from({ length: TRAIL_STEPS + 1 }, (_, i) => {
    const f = i / TRAIL_STEPS;
    const lift = 1 + Math.sin(f * Math.PI) * Math.min(angle * 0.13, 0.2);
    const wa = (Math.sin((1 - f) * angle) / Math.sin(angle)) * lift;
    const wb = (Math.sin(f * angle) / Math.sin(angle)) * lift;
    return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
  });
}

export default function OrbitGlobe({ pins, displayCurrency, ratesToInr }: OrbitGlobeProps) {
  const { currency, ratesToInr: rates } = useEffectiveCurrency(displayCurrency, ratesToInr);
  const [paused, setPaused] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const earthRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const controls = useRef({ paused: false, lon: null as number | null, redraw: () => {} });

  useEffect(() => {
    controls.current.paused = paused;
    controls.current.redraw();
  }, [paused]);

  useEffect(() => {
    const root = rootRef.current;
    const earthCanvas = earthRef.current;
    const overlay = overlayRef.current;
    const ctx = overlay?.getContext('2d');
    if (!root || !earthCanvas || !overlay || !ctx) return;

    const state = controls.current;
    const origin = ORIGIN_BY_CURRENCY[currency];
    const trails = HUBS.map(hub => buildTrail(origin, hub)).filter((t): t is Vec3[] => t !== null);
    const pinVecs = pins.map(pin => toVec(pin.at));
    // A country marker is redundant when a job is already pinned close by.
    const hubVecs = HUBS.map(toVec).filter(h => !pinVecs.some(p => h[0] * p[0] + h[1] * p[1] + h[2] * p[2] > 0.97));
    const cards = [...root.querySelectorAll<HTMLElement>('[data-pin]')];
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    state.lon ??= OPENING_LON[currency] * RAD;

    let width = 0, height = 0, radius = 0, centerX = 0, centerY = 0, tilt = 0, floor = 0, phone = false;
    let dpr = 1, quality = 1, frame = 0, last = 0, clock = 4, slow = 0;
    let earth: EarthRenderer | null = null;
    let onScreen = true, disposed = false, held = false;
    let dragX: number | null = null, velocity = 0, focusPin = -1;
    let sizes: { w: number; h: number }[] = [];
    let shown: number[] = [];
    const sideOf: number[] = [];

    const resize = () => {
      width = root.clientWidth;
      height = root.clientHeight;
      phone = width < 760;
      dpr = Math.min(devicePixelRatio || 1, phone ? 2 : 1.5);
      radius = phone ? Math.max(width * 0.98, 380) : Math.max(width * 0.56, height * 0.8);
      const search = root.parentElement?.querySelector('form')?.getBoundingClientRect();
      const top = root.getBoundingClientRect().top;
      floor = search ? search.bottom - top : height * 0.5;
      centerX = width / 2;
      centerY = floor + (phone ? 110 : 22) + radius;
      overlay.width = width * dpr;
      overlay.height = height * dpr;
      earthCanvas.width = Math.round(width * dpr * quality);
      earthCanvas.height = Math.round(height * dpr * quality);
      sizes = cards.map(card => ({ w: card.offsetWidth, h: card.offsetHeight }));
    };

    const project = (v: Vec3): Vec3 => {
      const lon = state.lon ?? 0;
      const x = v[0] * Math.cos(lon) - v[2] * Math.sin(lon);
      const z = v[2] * Math.cos(lon) + v[0] * Math.sin(lon);
      return [
        centerX + radius * x,
        centerY - radius * (v[1] * Math.cos(tilt) - z * Math.sin(tilt)),
        z * Math.cos(tilt) + v[1] * Math.sin(tilt)
      ];
    };

    const placeCards = (points: Vec3[]) => {
      const margin = phone ? 12 : 20;
      const usable = (i: number) => {
        const [x, y, z] = points[i];
        return z > 0.12 && x > margin && x < width - margin && y > floor + 14 && y < height - 24;
      };
      const rank = (i: number) => (i === focusPin ? 2e6 : 0) + (shown.includes(i) ? 1e6 : 0) + (pins[i].pay.salary_disclosed ? 400 : 0) - Math.abs(points[i][0] - centerX);
      const order = points.map((_, i) => i).filter(usable).sort((a, b) => rank(b) - rank(a));
      const taken: { x: number; y: number; w: number; h: number }[] = [];
      const next: number[] = [];
      for (const i of order) {
        if (next.length >= (phone ? 2 : 4)) break;
        const { w, h } = sizes[i];
        const [px, py] = points[i];
        const clampX = (x: number) => Math.max(margin, Math.min(x, width - margin - w));
        const sides = [
          { x: px + 18, y: py - h / 2 },
          { x: px - 18 - w, y: py - h / 2 },
          { x: clampX(px - w / 2), y: py + 18 },
          { x: clampX(px - w / 2), y: py - 18 - h }
        ];
        const fits = ({ x, y }: { x: number; y: number }) =>
          x >= margin && x + w <= width - margin && y >= floor + 14 && y + h <= height - 16 &&
          !(x + w > width - 90 && y + h > height - 80) &&
          !taken.some(b => x < b.x + b.w + 14 && x + w + 14 > b.x && y < b.y + b.h + 12 && y + h + 12 > b.y) &&
          !points.some(([dx, dy, dz]) => dz > 0.1 && dx > x - 6 && dx < x + w + 6 && dy > y - 6 && dy < y + h + 6);
        // Keep a label on the side it already has, so it glides with its city instead of hopping.
        const kept = shown.includes(i) ? sideOf[i] : -1;
        const side = kept >= 0 && fits(sides[kept]) ? kept : sides.findIndex(fits);
        if (side < 0) continue;
        sideOf[i] = side;
        const { x, y } = sides[side];
        taken.push({ x, y, w, h });
        next.push(i);
        cards[i].style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      }
      shown = next;
      cards.forEach((card, i) => card.toggleAttribute('data-shown', next.includes(i)));
    };

    const draw = () => {
      tilt = cameraTilt(state.lon ?? 0) + (phone ? 0.24 : 0);
      earth?.draw({
        centerX: centerX * dpr * quality,
        centerY: (height - centerY) * dpr * quality,
        radius: radius * dpr * quality,
        lon: state.lon ?? 0,
        tilt,
        time: clock
      });
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = 'round';
      trails.forEach((trail, n) => {
        const head = (clock * 0.16 + n * 0.137) % 1.4;
        const points = trail.map(project);
        for (let i = 0; i < TRAIL_STEPS; i++) {
          const a = points[i], b = points[i + 1];
          if (a[2] < 0.02 || b[2] < 0.02) continue;
          const glow = Math.max(0, 1 - Math.abs(head - i / TRAIL_STEPS) * 5);
          ctx.strokeStyle = glow > 0.05 ? `rgba(255,205,150,${0.2 + glow * 0.8})` : 'rgba(140,185,255,.2)';
          ctx.lineWidth = 1 + glow * 1.8;
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
          ctx.stroke();
        }
      });
      const pinPoints = pinVecs.map(project);
      [...hubVecs.map(project), ...pinPoints].forEach((p, i) => {
        if (p[2] < 0.05) return;
        const wave = (clock * 0.5 + i * 0.37) % 1;
        ctx.strokeStyle = `rgba(255,196,143,${1 - wave})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p[0], p[1], 4 + wave * 15, 0, 7);
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(p[0], p[1], 3.5, 0, 7);
        ctx.fill();
      });
      placeCards(pinPoints);
    };

    const still = () => motion.matches || state.paused;
    const tick = (now: number) => {
      const gap = now - last;
      const step = Math.min(gap / 1000, 0.05);
      last = now;
      if (!still()) {
        clock += step;
        // Weaker graphics chips get a softer globe instead of a stuttering page.
        slow = gap > 30 && gap < 400 ? slow + 1 : Math.max(0, slow - 0.5);
        if (slow > 24 && quality > 0.5) {
          quality *= 0.75;
          slow = 0;
          resize();
        }
      }
      if (dragX === null) {
        if (Math.abs(velocity) > 0.01) {
          state.lon = (state.lon ?? 0) + velocity * step;
          velocity *= Math.exp(-step * 2.6);
        } else if (!still() && !held) {
          state.lon = (state.lon ?? 0) + IDLE_SPIN * step;
        }
      }
      draw();
      const moving = dragX !== null || Math.abs(velocity) > 0.01;
      frame = onScreen && !document.hidden && (!still() || moving) ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
      if (frame || disposed || !onScreen || document.hidden) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    state.redraw = wake;

    let lastMove = 0;
    const onDown = (e: PointerEvent) => {
      dragX = e.clientX;
      lastMove = e.timeStamp;
      velocity = 0;
      overlay.setPointerCapture(e.pointerId);
      const box = overlay.getBoundingClientRect();
      const points = pinVecs.map(project);
      focusPin = points.findIndex(p => p[2] > 0.1 && Math.hypot(p[0] - (e.clientX - box.left), p[1] - (e.clientY - box.top)) < 24);
      wake();
    };
    const onMove = (e: PointerEvent) => {
      if (dragX === null) return;
      const turn = -(e.clientX - dragX) / radius;
      const gap = Math.max(e.timeStamp - lastMove, 1) / 1000;
      state.lon = (state.lon ?? 0) + turn;
      velocity = motion.matches ? 0 : Math.max(-2.5, Math.min(2.5, turn / gap));
      dragX = e.clientX;
      lastMove = e.timeStamp;
    };
    const onUp = (e: PointerEvent) => {
      if (e.timeStamp - lastMove > 90) velocity = 0;
      dragX = null;
    };
    const hold = (e: Event) => { held = (e.target as Element).closest('[data-pin]') !== null; };
    const release = () => { held = false; };
    const relayout = () => { resize(); wake(); };
    const onLost = (e: Event) => { e.preventDefault(); earth = null; earthCanvas.style.opacity = '0'; };

    resize();
    wake();
    const land = new Image();
    land.src = '/earth-land.png';
    const start = () => {
      if (disposed) return;
      earth = createEarth(earthCanvas, land);
      earthCanvas.style.opacity = earth ? '1' : '0';
      wake();
    };
    land.decode().then(start, () => {});
    void document.fonts?.ready.then(() => { if (!disposed) relayout(); });

    const sizeWatch = new ResizeObserver(relayout);
    sizeWatch.observe(root);
    const viewWatch = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; wake(); });
    viewWatch.observe(root);
    document.addEventListener('visibilitychange', wake);
    motion.addEventListener('change', wake);
    earthCanvas.addEventListener('webglcontextlost', onLost);
    earthCanvas.addEventListener('webglcontextrestored', start);
    overlay.addEventListener('pointerdown', onDown);
    overlay.addEventListener('pointermove', onMove);
    overlay.addEventListener('pointerup', onUp);
    overlay.addEventListener('pointercancel', onUp);
    root.addEventListener('pointerover', hold);
    root.addEventListener('pointerleave', release);
    root.addEventListener('focusin', hold);
    root.addEventListener('focusout', release);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      state.redraw = () => {};
      earth?.dispose();
      sizeWatch.disconnect();
      viewWatch.disconnect();
      document.removeEventListener('visibilitychange', wake);
      motion.removeEventListener('change', wake);
      earthCanvas.removeEventListener('webglcontextlost', onLost);
      earthCanvas.removeEventListener('webglcontextrestored', start);
      overlay.removeEventListener('pointerdown', onDown);
      overlay.removeEventListener('pointermove', onMove);
      overlay.removeEventListener('pointerup', onUp);
      overlay.removeEventListener('pointercancel', onUp);
      root.removeEventListener('pointerover', hold);
      root.removeEventListener('pointerleave', release);
      root.removeEventListener('focusin', hold);
      root.removeEventListener('focusout', release);
    };
  }, [pins, currency]);

  return (
    <div ref={rootRef} className={styles.globe}>
      <canvas ref={earthRef} className={styles.earth} aria-hidden="true" />
      <canvas
        ref={overlayRef}
        className={styles.overlay}
        role="img"
        aria-label="Earth from orbit with live job openings marked. Drag to turn it. Every country is also linked further down the page."
      />
      {pins.map(pin => {
        const { formattedSalary, formattedEquivalent, periodLabel } = formatDisclosedCompensation(pin.pay, currency, rates);
        return (
          <Link key={pin.id} href={`/jobs/${pin.id}`} prefetch={false} className={styles.pin} data-pin>
            <strong>{pin.title}</strong>
            <span>{pin.company}, {pin.place}</span>
            {formattedSalary && (
              <em>{formattedEquivalent ? `≈ ${formattedEquivalent}` : formattedSalary}{periodLabel && ` / ${periodLabel}`}</em>
            )}
          </Link>
        );
      })}
      <button type="button" className={styles.pause} onClick={() => setPaused(p => !p)} aria-label={paused ? 'Resume globe motion' : 'Pause globe motion'}>
        {paused ? <Play size={16} /> : <Pause size={16} />}
      </button>
    </div>
  );
}
