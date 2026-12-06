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
    { v: highs95[n - 1], label: `95% ${money(highs95[n - 1])}`, color: '#6b7280' },
    { v: highs[n - 1], label: `80% ${money(highs[n - 1])}`, color: '#22d3ee' },
    { v: lastClose, label: `Now ${money(lastClose)}`, color: '#f3f4f6' },
    { v: lows[n - 1], label: `80% ${money(lows[n - 1])}`, color: '#22d3ee' },
    { v: lows95[n - 1], label: `95% ${money(lows95[n - 1])}`, color: '#6b7280' },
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
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#34d399" stopOpacity="0.24" />
          </linearGradient>
          <linearGradient id="cone95Grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.10" />
          </linearGradient>
        </defs>

        {yTicks.map((v, k) => (
          <g key={k}>
            <line x1={padL} x2={W - padR} y1={py(v)} y2={py(v)} stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
            <text x={padL - 10} y={py(v) + 3} textAnchor="end" style={{ fontFamily: 'var(--mono)', fontSize: 10, fill: '#6b7280' }}>
              {money(v)}
            </text>
          </g>
        ))}

        <polygon points={band95} fill="url(#cone95Grad)" />
        <polygon points={band80} fill="url(#cone80Grad)" />
        <path d={hi80Line} fill="none" stroke="rgba(34,211,238,0.55)" strokeWidth={1.2} />
        <path d={lo80Line} fill="none" stroke="rgba(34,211,238,0.55)" strokeWidth={1.2} />

        <line
          x1={px(0)} x2={px(n)} y1={py(lastClose)} y2={py(lastClose)}
          stroke="rgba(243,244,246,0.45)" strokeWidth={1.2} strokeDasharray="4 4"
        />
        <circle cx={px(0)} cy={py(lastClose)} r={4} fill="#22d3ee" stroke="#08090c" strokeWidth={1.5} />

        {hoverIdx != null && (
          <g>
            <line
              x1={px(hoverIdx + 1)} x2={px(hoverIdx + 1)}
              y1={padT} y2={H - padB}
              stroke="rgba(34,211,238,0.45)" strokeWidth={1} strokeDasharray="3 3"
            />
            <circle cx={px(hoverIdx + 1)} cy={py(highs[hoverIdx])} r={3.5} fill="#22d3ee" />
            <circle cx={px(hoverIdx + 1)} cy={py(lows[hoverIdx])} r={3.5} fill="#22d3ee" />
            <circle cx={px(hoverIdx + 1)} cy={py(highs95[hoverIdx])} r={2.5} fill="#9ca3af" />
            <circle cx={px(hoverIdx + 1)} cy={py(lows95[hoverIdx])} r={2.5} fill="#9ca3af" />
          </g>
        )}

        {positionedLabels.map((e, i) => (
          <text key={i} x={px(n) + 10} y={e.y} style={{ fontFamily: 'var(--mono)', fontSize: 10, fill: e.color }}>
            {e.label}
          </text>
        ))}

        <text x={px(0)} y={H - 8} textAnchor="start" style={{ fontFamily: 'var(--mono)', fontSize: 10, fill: '#6b7280' }}>
          Last close
        </text>
        <text x={px(n)} y={H - 8} textAnchor="end" style={{ fontFamily: 'var(--mono)', fontSize: 10, fill: '#6b7280' }}>
          {new Date(`${dates[n - 1]}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
        </text>
      </svg>

      {hoverIdx != null && (
        <div
          style={{
            marginTop: 8,
            padding: '8px 12px',
            borderRadius: 6,
            background: 'var(--surface-2)',
            border: '1px solid var(--border-strong)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '16px',
            fontFamily: 'var(--mono)',
            fontSize: 11.5,
          }}
        >
          <span style={{ color: 'var(--cyan)' }}>Day {hoverIdx + 1} · {activeDate}</span>
          {moves[hoverIdx] != null && <span>1σ: ±{Number(moves[hoverIdx]).toFixed(2)}%</span>}
          <span>80%: {money(lows[hoverIdx])} – {money(highs[hoverIdx])}</span>
          <span style={{ color: 'var(--ink-2)' }}>95%: {money(lows95[hoverIdx])} – {money(highs95[hoverIdx])}</span>
        </div>
      )}
    </div>
  );
}
