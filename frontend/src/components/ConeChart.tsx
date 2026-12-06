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

export function ConeChart({ lastClose, lows, highs, lows95, highs95, dates, moves = [] }: ConeChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const n = lows.length;

  const W = 760;
  const H = 260;
  const padL = 68;
  const padR = 110;
  const padT = 18;
  const padB = 30;

  const { lo, hi, yTicks } = useMemo(() => {
    const mn = Math.min(lastClose, ...lows95);
    const mx = Math.max(lastClose, ...highs95);
    const span = mx - mn || lastClose * 0.02;
    const minVal = mn - span * 0.08;
    const maxVal = mx + span * 0.08;
    const ticks = Array.from({ length: 5 }, (_, k) => minVal + (k / 4) * (maxVal - minVal));
    return { lo: minVal, hi: maxVal, yTicks: ticks };
  }, [lastClose, lows95, highs95]);

  if (!n) return null;

  const px = (i: number) => padL + (i / n) * (W - padL - padR);
  const py = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const money = (v: number) => `$${v.toFixed(2)}`;

  const band95 = [
    ...[lastClose, ...highs95].map((v, i) => `${px(i)},${py(v)}`),
    ...[lastClose, ...lows95].map((v, i) => `${px(i)},${py(v)}`).reverse(),
  ].join(' ');

  const band80 = [
    ...[lastClose, ...highs].map((v, i) => `${px(i)},${py(v)}`),
    ...[lastClose, ...lows].map((v, i) => `${px(i)},${py(v)}`).reverse(),
  ].join(' ');

  const hi80Line = [lastClose, ...highs].map((v, i) => `${i === 0 ? 'M' : 'L'}${px(i)},${py(v)}`).join(' ');
  const lo80Line = [lastClose, ...lows].map((v, i) => `${i === 0 ? 'M' : 'L'}${px(i)},${py(v)}`).join(' ');

  const endLabels = [
    { v: highs95[n - 1], label: `95% ${money(highs95[n - 1])}`, color: '#94a3b8' },
    { v: highs[n - 1], label: `80% ${money(highs[n - 1])}`, color: '#4f46e5' },
    { v: lastClose, label: `Now ${money(lastClose)}`, color: '#0f172a' },
    { v: lows[n - 1], label: `80% ${money(lows[n - 1])}`, color: '#4f46e5' },
    { v: lows95[n - 1], label: `95% ${money(lows95[n - 1])}`, color: '#94a3b8' },
  ];
  let prevY = -Infinity;
  const positionedLabels = endLabels.map((e) => {
    const y = Math.max(py(e.v) + 3, prevY + 13);
    prevY = y;
    return { ...e, y };
  });

  function handleMove(e: React.MouseEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const frac = (relX - padL) / (W - padL - padR);
    const dayIdx = Math.round(frac * n) - 1;
    if (dayIdx >= 0 && dayIdx < n) setHoverIdx(dayIdx);
    else setHoverIdx(null);
  }

  const activeDate = hoverIdx != null
    ? new Date(`${dates[hoverIdx]}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : null;

  return (
    <div style={{ position: 'relative' }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: '100%', height: 'auto', display: 'block', cursor: 'crosshair' }}
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="cone80Grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#818cf8" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#818cf8" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id="cone95Grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#c7d2fe" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#c7d2fe" stopOpacity="0.6" />
          </linearGradient>
        </defs>

        {yTicks.map((v, k) => (
          <g key={k}>
            <line x1={padL} x2={W - padR} y1={py(v)} y2={py(v)} stroke="#eef0f3" strokeWidth={1} />
            <text x={padL - 10} y={py(v) + 3} textAnchor="end" style={{ fontFamily: 'var(--sans)', fontSize: 11, fill: '#94a3b8' }}>
              {money(v)}
            </text>
          </g>
        ))}

        <polygon points={band95} fill="url(#cone95Grad)" />
        <polygon points={band80} fill="url(#cone80Grad)" />
        <path d={hi80Line} fill="none" stroke="#6366f1" strokeWidth={1.2} />
        <path d={lo80Line} fill="none" stroke="#6366f1" strokeWidth={1.2} />

        <line
          x1={px(0)} x2={px(n)} y1={py(lastClose)} y2={py(lastClose)}
          stroke="#0f172a" strokeWidth={1.2} strokeDasharray="4 4"
        />
        <circle cx={px(0)} cy={py(lastClose)} r={4} fill="#4f46e5" stroke="#ffffff" strokeWidth={1.5} />

        {hoverIdx != null && (
          <g>
            <line
              x1={px(hoverIdx + 1)} x2={px(hoverIdx + 1)}
              y1={padT} y2={H - padB}
              stroke="#6366f1" strokeWidth={1} strokeDasharray="3 3"
            />
            <circle cx={px(hoverIdx + 1)} cy={py(highs[hoverIdx])} r={3.5} fill="#4f46e5" />
            <circle cx={px(hoverIdx + 1)} cy={py(lows[hoverIdx])} r={3.5} fill="#4f46e5" />
            <circle cx={px(hoverIdx + 1)} cy={py(highs95[hoverIdx])} r={2.5} fill="#94a3b8" />
            <circle cx={px(hoverIdx + 1)} cy={py(lows95[hoverIdx])} r={2.5} fill="#94a3b8" />
          </g>
        )}

        {positionedLabels.map((e, i) => (
          <text key={i} x={px(n) + 10} y={e.y} style={{ fontFamily: 'var(--sans)', fontSize: 11, fill: e.color }}>
            {e.label}
          </text>
        ))}

        <text x={px(0)} y={H - 8} textAnchor="start" style={{ fontFamily: 'var(--sans)', fontSize: 11, fill: '#94a3b8' }}>
          Last close
        </text>
        <text x={px(n)} y={H - 8} textAnchor="end" style={{ fontFamily: 'var(--sans)', fontSize: 11, fill: '#94a3b8' }}>
          {new Date(`${dates[n - 1]}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
        </text>
      </svg>

      <div className="chart-tip">
        {hoverIdx != null ? (
          <>
            <strong style={{ color: 'var(--accent)' }}>Day {hoverIdx + 1} · {activeDate}</strong>
            {moves[hoverIdx] != null && <span>Typical move ±{Number(moves[hoverIdx]).toFixed(2)}%</span>}
            <span>80%: <span className="num">{money(lows[hoverIdx])} – {money(highs[hoverIdx])}</span></span>
            <span className="muted">95%: <span className="num">{money(lows95[hoverIdx])} – {money(highs95[hoverIdx])}</span></span>
          </>
        ) : (
          <span className="subtle">Hover over the chart to inspect any day.</span>
        )}
      </div>
    </div>
  );
}
