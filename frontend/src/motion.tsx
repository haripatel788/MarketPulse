import { useEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Adds `.in` to every `[data-reveal]` element inside `root` once it scrolls into view. */
export function useReveal(root: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const targets = Array.from(el.querySelectorAll<HTMLElement>('[data-reveal]:not(.in)'));
    if (prefersReducedMotion()) {
      targets.forEach((t) => t.classList.add('in'));
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          obs.unobserve(e.target);
        }
      }),
      { threshold: 0.15, rootMargin: '0px 0px -8% 0px' },
    );
    targets.forEach((t) => obs.observe(t));
    return () => obs.disconnect();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}

/** 0 when the element's top reaches the viewport bottom, 1 when its bottom reaches the viewport top-ish (sticky sections). */
export function useScrollProgress(ref: RefObject<HTMLElement | null>) {
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      const raw = total > 0 ? -r.top / total : (window.innerHeight - r.top) / (window.innerHeight + r.height);
      setP(Math.min(1, Math.max(0, raw)));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(raf);
    };
  }, [ref]);
  return p;
}

export function useInView<T extends HTMLElement>(threshold = 0.3) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setInView(true);
        obs.disconnect();
      }
    }, { threshold });
    obs.observe(el);
    return () => obs.disconnect();
  }, [threshold]);
  return [ref, inView] as const;
}

export function CountUp({ to, decimals = 0, prefix = '', suffix = '', duration = 1400, start = true }: {
  to: number; decimals?: number; prefix?: string; suffix?: string; duration?: number; start?: boolean;
}) {
  const [v, setV] = useState(prefersReducedMotion() ? to : 0);
  useEffect(() => {
    if (!start) return;
    if (prefersReducedMotion()) { setV(to); return; }
    let raf = 0;
    const t0 = performance.now();
    const from = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      const eased = 1 - Math.pow(1 - k, 4);
      setV(from + (to - from) * eased);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, duration, start]);
  return <>{prefix}{v.toFixed(decimals)}{suffix}</>;
}

type VTDoc = Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } };

/** Circular "iris" reveal of the next screen, expanding from (x, y). Falls back to an overlay wipe. */
export function irisTransition(apply: () => void, x: number, y: number) {
  const doc = document as VTDoc;
  if (prefersReducedMotion()) { apply(); return; }
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const root = document.documentElement;

  if (doc.startViewTransition) {
    root.classList.add('vt-iris');
    root.style.setProperty('--iris-x', `${x}px`);
    root.style.setProperty('--iris-y', `${y}px`);
    const t = doc.startViewTransition(() => flushSync(apply));
    t.ready.then(() => {
      const opts = { duration: 950, easing: 'cubic-bezier(.76,0,.24,1)', fill: 'both' as const };
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { ...opts, pseudoElement: '::view-transition-new(root)' },
      );
      root.animate(
        { transform: ['scale(1)', 'scale(0.94)'], filter: ['brightness(1)', 'brightness(0.45)'] },
        { ...opts, pseudoElement: '::view-transition-old(root)' },
      );
    });
    t.finished.finally(() => root.classList.remove('vt-iris'));
    return;
  }

  const ring = document.createElement('div');
  ring.className = 'iris-fallback';
  ring.style.setProperty('--iris-x', `${x}px`);
  ring.style.setProperty('--iris-y', `${y}px`);
  ring.style.setProperty('--iris-r', `${r}px`);
  document.body.appendChild(ring);
  window.setTimeout(apply, 520);
  window.setTimeout(() => ring.remove(), 1100);
}
