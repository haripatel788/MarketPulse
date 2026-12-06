import { useMemo, useState } from 'react';

const W = 1000;
const H = 360;
const PAD_T = 24;
const PAD_B = 28;
const HIST_X0 = 16;
const NOW_X = 560;
const CONE_X1 = 900;
const MAX_DAYS = 30;
const HIST_N = 72;

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeHistory(seed: number, start: number, vol: number) {
  const rnd = mulberry32(seed);
  const pts = [start];
  for (let i = 1; i < HIST_N; i++) {
    const shock = (rnd() + rnd() + rnd() - 1.5) * 2 * vol;
    pts.push(pts[i - 1] * Math.exp(shock));
  }
  return pts;
}

export interface ConeHover { day: number; lo80: number; hi80: number; lo95: number; hi95: number; move: number }

interface ConeSceneProps {
  dailyVol?: number;
  histFrac?: number;
  volFrac?: number;
  coneFrac?: number;
  animateIn?: boolean;
  interactive?: boolean;
  showLabels?: boolean;
  onHover?: (h: ConeHover | null) => void;
  seed?: number;
}

export function ConeScene({
  dailyVol = 0.017, histFrac = 1, volFrac = 0, coneFrac = 1, animateIn = false,
  interactive = false, showLabels = true, onHover, seed = 7,
}: ConeSceneProps) {
  const [hover, setHover] = useState<number | null>(null);
  const hist = useMemo(() => makeHistory(seed, 100, dailyVol * 0.85), [seed, dailyVol]);
  const last = hist[hist.length - 1];

  const geo = useMemo(() => {
    const maxS = 1.96 * dailyVol * Math.sqrt(MAX_DAYS);
    const lo = Math.min(...hist, last * Math.exp(-maxS));
    const hi = Math.max(...hist, last * Math.exp(maxS));
    const span = hi - lo;
    const y = (v: number) => PAD_T + (1 - (v - (lo - span * 0.04)) / (span * 1.08)) * (H - PAD_T - PAD_B);
    const hx = (i: number) => HIST_X0 + (i / (HIST_N - 1)) * (NOW_X - HIST_X0);
    const dx = (d: number) => NOW_X + (d / MAX_DAYS) * (CONE_X1 - NOW_X);
    const histPath = hist.map((v, i) => `${i ? 'L' : 'M'}${hx(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const ribbon: string[] = [];
    const ribbonLo: string[] = [];
    for (let i = 0; i < HIST_N; i++) {
      const a = Math.max(0, i - 10);
      const win = hist.slice(a, i + 1);
      const rets = win.slice(1).map((v, k) => Math.log(v / win[k]));
      const sd = rets.length > 1 ? Math.sqrt(rets.reduce((s, r) => s + r * r, 0) / rets.length) : dailyVol;
      ribbon.push(`${hx(i)},${y(hist[i] * Math.exp(2.2 * sd))}`);
      ribbonLo.push(`${hx(i)},${y(hist[i] * Math.exp(-2.2 * sd))}`);
    }
    return { y, hx, dx, histPath, ribbon: [...ribbon, ...ribbonLo.reverse()].join(' ') };
  }, [hist, last, dailyVol]);

  const days = Math.max(1, Math.round(coneFrac * MAX_DAYS));
  const band = (d: number) => {
    const s = dailyVol * Math.sqrt(d);
    return { hi95: last * Math.exp(1.96 * s), hi80: last * Math.exp(1.28 * s), lo80: last * Math.exp(-1.28 * s), lo95: last * Math.exp(-1.96 * s), move: s * 100 };
  };
  const steps = Array.from({ length: days + 1 }, (_, d) => ({ d, ...band(d) }));
  const poly = (a: 'hi95' | 'hi80', b: 'lo95' | 'lo80') =>
    [...steps.map((p) => `${geo.dx(p.d)},${geo.y(p[a])}`), ...[...steps].reverse().map((p) => `${geo.dx(p.d)},${geo.y(p[b])}`)].join(' ');
  const edge = (k: 'hi80' | 'lo80') => steps.map((p, i) => `${i ? 'L' : 'M'}${geo.dx(p.d)},${geo.y(p[k])}`).join('');
  const end = steps[steps.length - 1];
  const nowY = geo.y(last);
  const coneVisible = coneFrac > 0;

  function handleMove(e: React.MouseEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    if (x < NOW_X) { setHover(null); onHover?.(null); return; }
    const d = Math.min(days, Math.max(1, Math.round(((x - NOW_X) / (CONE_X1 - NOW_X)) * MAX_DAYS)));
    setHover(d);
    const b = band(d);
    onHover?.({ day: d, lo80: b.lo80, hi80: b.hi80, lo95: b.lo95, hi95: b.hi95, move: b.move });
  }

  const hb = hover != null ? band(hover) : null;
  const a = (cls: string, d: number) => (animateIn ? { className: cls, style: { '--d': `${d}s` } as React.CSSProperties } : {});

  return (
    <svg
      className="cone-svg"
      viewBox={`0 0 ${W} ${H}`}
      onMouseMove={interactive ? handleMove : undefined}
      onMouseLeave={interactive ? () => { setHover(null); onHover?.(null); } : undefined}
      style={{ cursor: interactive ? 'crosshair' : undefined }}
      role="img"
      aria-label="Price history followed by a widening forecast cone"
    >
      <g className="grid">
        {[0.2, 0.4, 0.6, 0.8].map((k) => <line key={k} x1={0} x2={W} y1={PAD_T + k * (H - PAD_T - PAD_B)} y2={PAD_T + k * (H - PAD_T - PAD_B)} />)}
        <line x1={NOW_X} x2={NOW_X} y1={PAD_T} y2={H - PAD_B} strokeDasharray="2 5" />
      </g>

      <polygon points={geo.ribbon} fill="var(--cone-95)" style={{ opacity: volFrac, transition: 'opacity .4s' }} />

      <path
        d={geo.histPath}
        pathLength={1}
        className={animateIn ? 'hist draw' : 'hist'}
        style={animateIn ? ({ '--len': 1, '--d': '0.2s' } as React.CSSProperties) : { strokeDasharray: 1, strokeDashoffset: 1 - histFrac }}
      />

      {coneVisible && (
        <g {...a('sweep', 1.6)}>
          <polygon className="band95" points={poly('hi95', 'lo95')} />
          <polygon className="band80" points={poly('hi80', 'lo80')} />
          <path className="edge" d={edge('hi80')} />
          <path className="edge" d={edge('lo80')} />
          <line className="mid" x1={NOW_X} x2={geo.dx(days)} y1={nowY} y2={nowY} />
        </g>
      )}

      {histFrac >= 0.999 && (
        <g {...a('fade-in', 1.5)}>
          <circle className="now-ring" cx={NOW_X} cy={nowY} r={5} />
          <circle className="now" cx={NOW_X} cy={nowY} r={5} />
        </g>
      )}

      {showLabels && coneVisible && (
        <g {...a('fade-in', 2.6)}>
          {([
            ['95%', end.hi95, 'var(--ink-3)'],
            ['80%', end.hi80, 'var(--cone-line)'],
            ['80%', end.lo80, 'var(--cone-line)'],
            ['95%', end.lo95, 'var(--ink-3)'],
          ] as const).map(([name, v, c]) => {
            const pct = (v / last - 1) * 100;
            return (
              <text key={`${name}${v}`} x={geo.dx(days) + 12} y={geo.y(v) + 4} className="axis" style={{ fill: c }}>
                {name}  {pct >= 0 ? '+' : ''}{pct.toFixed(1)}%
              </text>
            );
          })}
          <text x={NOW_X} y={H - 8} className="axis" textAnchor="middle">today</text>
          <text x={geo.dx(days)} y={H - 8} className="axis" textAnchor="middle">+{days}d</text>
        </g>
      )}

      {hb && hover != null && (
        <g>
          <line className="cursor-line" x1={geo.dx(hover)} x2={geo.dx(hover)} y1={PAD_T} y2={H - PAD_B} />
          <circle cx={geo.dx(hover)} cy={geo.y(hb.hi80)} r={4} fill="var(--cone-line)" />
          <circle cx={geo.dx(hover)} cy={geo.y(hb.lo80)} r={4} fill="var(--cone-line)" />
          <circle cx={geo.dx(hover)} cy={geo.y(hb.hi95)} r={3} fill="var(--ink-3)" />
          <circle cx={geo.dx(hover)} cy={geo.y(hb.lo95)} r={3} fill="var(--ink-3)" />
        </g>
      )}
    </svg>
  );
}
