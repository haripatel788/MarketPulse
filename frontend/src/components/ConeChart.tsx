import { useMemo, useState } from 'react';

interface ConeChartProps {
  lastClose: number;
  lows: number[];
  highs: number[];
  lows95: number[];
  highs95: number[];
  dates: string[];
  moves?: number[];
}

const W = 760;
const H = 280;
const PAD_L = 64;
const PAD_R = 118;
const PAD_T = 18;
const PAD_B = 30;

export function ConeChart({ lastClose, lows, highs, lows95, highs95, dates, moves = [] }: ConeChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const n = lows.length;

  const { lo, hi, yTicks } = useMemo(() => {
    const mn = Math.min(lastClose, ...lows95);
    const mx = Math.max(lastClose, ...highs95);
    const span = mx - mn || lastClose * 0.02;
    const minVal = mn - span * 0.08;
    const maxVal = mx + span * 0.08;
    return { lo: minVal, hi: maxVal, yTicks: Array.from({ length: 5 }, (_, k) => minVal + (k / 4) * (maxVal - minVal)) };
  }, [lastClose, lows95, highs95]);

  if (!n) return null;

  const px = (i: number) => PAD_L + (i / n) * (W - PAD_L - PAD_R);
  const py = (v: number) => PAD_T + (1 - (v - lo) / (hi - lo)) * (H - PAD_T - PAD_B);
  const money = (v: number) => `$${v.toFixed(2)}`;
  const series = (arr: number[]) => [lastClose, ...arr];
  const band = (top: number[], bot: number[]) => [
    ...series(top).map((v, i) => `${px(i)},${py(v)}`),
    ...series(bot).map((v, i) => `${px(i)},${py(v)}`).reverse(),
  ].join(' ');
  const line = (arr: number[]) => series(arr).map((v, i) => `${i ? 'L' : 'M'}${px(i)},${py(v)}`).join(' ');

  const labels = [
    { v: highs95[n - 1], t: `95%  ${money(highs95[n - 1])}`, c: 'var(--ink-3)' },
    { v: highs[n - 1], t: `80%  ${money(highs[n - 1])}`, c: 'var(--cone-line)' },
    { v: lastClose, t: `Now  ${money(lastClose)}`, c: 'var(--ink)' },
    { v: lows[n - 1], t: `80%  ${money(lows[n - 1])}`, c: 'var(--cone-line)' },
    { v: lows95[n - 1], t: `95%  ${money(lows95[n - 1])}`, c: 'var(--ink-3)' },
  ];
  let prevY = -Infinity;
  const placed = labels.map((l) => {
    const y = Math.max(py(l.v) + 4, prevY + 14);
    prevY = y;
    return { ...l, y };
  });

  function handleMove(e: React.MouseEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const idx = Math.round(((x - PAD_L) / (W - PAD_L - PAD_R)) * n) - 1;
    setHoverIdx(idx >= 0 && idx < n ? idx : null);
  }

  const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  return (
    <div>
      <svg className="cone-svg" viewBox={`0 0 ${W} ${H}`} style={{ cursor: 'crosshair' }} onMouseMove={handleMove} onMouseLeave={() => setHoverIdx(null)}>
        <g className="grid">
          {yTicks.map((v, k) => (
            <g key={k}>
              <line x1={PAD_L} x2={W - PAD_R} y1={py(v)} y2={py(v)} />
              <text x={PAD_L - 10} y={py(v) + 3} textAnchor="end" className="axis">{money(v)}</text>
            </g>
          ))}
        </g>

        <g className="sweep" style={{ '--d': '0.15s' } as React.CSSProperties}>
          <polygon className="band95" points={band(highs95, lows95)} />
          <polygon className="band80" points={band(highs, lows)} />
          <path className="edge" d={line(highs)} />
          <path className="edge" d={line(lows)} />
        </g>
        <line className="mid" x1={px(0)} x2={px(n)} y1={py(lastClose)} y2={py(lastClose)} />
        <circle className="now-ring" cx={px(0)} cy={py(lastClose)} r={4.5} />
        <circle className="now" cx={px(0)} cy={py(lastClose)} r={4.5} />

        {hoverIdx != null && (
          <g>
            <line className="cursor-line" x1={px(hoverIdx + 1)} x2={px(hoverIdx + 1)} y1={PAD_T} y2={H - PAD_B} />
            <circle cx={px(hoverIdx + 1)} cy={py(highs[hoverIdx])} r={4} fill="var(--cone-line)" />
            <circle cx={px(hoverIdx + 1)} cy={py(lows[hoverIdx])} r={4} fill="var(--cone-line)" />
            <circle cx={px(hoverIdx + 1)} cy={py(highs95[hoverIdx])} r={3} fill="var(--ink-3)" />
            <circle cx={px(hoverIdx + 1)} cy={py(lows95[hoverIdx])} r={3} fill="var(--ink-3)" />
          </g>
        )}

        <g className="fade-in" style={{ '--d': '1.2s' } as React.CSSProperties}>
          {placed.map((l, i) => (
            <text key={i} x={px(n) + 12} y={l.y} className="axis" style={{ fill: l.c }}>{l.t}</text>
          ))}
        </g>
        <text x={px(0)} y={H - 8} className="axis">Last close</text>
        <text x={px(n)} y={H - 8} textAnchor="end" className="axis">{fmtDate(dates[n - 1])}</text>
      </svg>

      <div className="chart-tip">
        {hoverIdx != null ? (
          <>
            <strong key={`d${hoverIdx}`} className="accent">Day {hoverIdx + 1} · {fmtDate(dates[hoverIdx])}</strong>
            {moves[hoverIdx] != null && <span key={`m${hoverIdx}`}>Typical move ±{Number(moves[hoverIdx]).toFixed(2)}%</span>}
            <span key={`r${hoverIdx}`}>80% <span className="num">{money(lows[hoverIdx])} – {money(highs[hoverIdx])}</span></span>
            <span key={`s${hoverIdx}`} className="muted">95% <span className="num">{money(lows95[hoverIdx])} – {money(highs95[hoverIdx])}</span></span>
          </>
        ) : (
          <span className="subtle">Move across the chart to read any day.</span>
        )}
      </div>
    </div>
  );
}
