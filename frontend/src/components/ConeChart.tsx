import { useMemo, useState } from 'react';

interface ConeChartProps {
  lastClose: number;
  lows: number[];
  highs: number[];
  lows95: number[];
  highs95: number[];
  dates: string[];
  moves?: number[];
  activeDayIdx?: number | null;
  onHoverDay?: (idx: number | null) => void;
}

export function ConeChart({
  lastClose,
  lows,
  highs,
  lows95,
  highs95,
  dates,
  moves = [],
  activeDayIdx,
  onHoverDay,
}: ConeChartProps) {
  const [internalHoverIdx, setInternalHoverIdx] = useState<number | null>(null);
  const isControlled = activeDayIdx !== undefined;
  const hoverIdx = isControlled ? activeDayIdx : internalHoverIdx;
  const setHoverIdx = (idx: number | null) => {
    if (onHoverDay) onHoverDay(idx);
    if (!isControlled) setInternalHoverIdx(idx);
  };
  const n = lows.length;

  const W = 760;
  const H = 280;
  const padL = 82;
  const padR = 136;
  const padT = 20;
  const padB = 34;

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
    { v: highs95[n - 1], label: `95% ${money(highs95[n - 1])}`, color: '#6e6d68' },
    { v: highs[n - 1], label: `80% ${money(highs[n - 1])}`, color: '#1b4965' },
    { v: lastClose, label: `Now ${money(lastClose)}`, color: '#111110' },
    { v: lows[n - 1], label: `80% ${money(lows[n - 1])}`, color: '#1b4965' },
    { v: lows95[n - 1], label: `95% ${money(lows95[n - 1])}`, color: '#6e6d68' },
  ];

  // Push overlapping labels apart, then clamp inside chart vertical bounds
  const minGap = 14;
  const maxY = H - padB - 2;
  const ys = endLabels.map((e) => py(e.v) + 3);
  for (let i = 1; i < ys.length; i++) {
    ys[i] = Math.max(ys[i], ys[i - 1] + minGap);
  }
  if (ys[ys.length - 1] > maxY) {
    ys[ys.length - 1] = maxY;
    for (let i = ys.length - 2; i >= 0; i--) {
      ys[i] = Math.min(ys[i], ys[i + 1] - minGap);
    }
  }
  const positionedLabels = endLabels.map((e, i) => ({ ...e, y: ys[i] }));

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
    <div>
      <svg
        className="cone-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Calibrated ${n}-day volatility price cone from ${money(lastClose)}`}
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <title>Calibrated {n}-day volatility price cone</title>

        {yTicks.map((v, k) => (
          <g key={k}>
            <line x1={padL} x2={W - padR} y1={py(v)} y2={py(v)} stroke="#e6e5e0" strokeWidth={1} />
            <text
              x={padL - 10}
              y={py(v) + 4}
              textAnchor="end"
              fontFamily="IBM Plex Mono, monospace"
              fontSize="13"
              fill="#6e6d68"
            >
              {money(v)}
            </text>
          </g>
        ))}

        <polygon points={band95} fill="rgba(27,73,101,0.07)" />
        <polygon points={band80} fill="rgba(27,73,101,0.16)" />
        <path d={hi80Line} fill="none" stroke="rgba(27,73,101,0.6)" strokeWidth={1.25} />
        <path d={lo80Line} fill="none" stroke="rgba(27,73,101,0.6)" strokeWidth={1.25} />

        <line
          x1={px(0)} x2={px(n)} y1={py(lastClose)} y2={py(lastClose)}
          stroke="#111110" strokeOpacity={0.45} strokeWidth={1.2} strokeDasharray="4 4"
        />
        <circle cx={px(0)} cy={py(lastClose)} r={4} fill="#111110" stroke="#ffffff" strokeWidth={1.5} />

        {hoverIdx != null && (
          <g>
            <line
              x1={px(hoverIdx + 1)} x2={px(hoverIdx + 1)}
              y1={padT} y2={H - padB}
              stroke="#1b4965" strokeOpacity={0.45} strokeWidth={1} strokeDasharray="3 3"
            />
            <circle cx={px(hoverIdx + 1)} cy={py(highs[hoverIdx])} r={3.5} fill="#1b4965" />
            <circle cx={px(hoverIdx + 1)} cy={py(lows[hoverIdx])} r={3.5} fill="#1b4965" />
            <circle cx={px(hoverIdx + 1)} cy={py(highs95[hoverIdx])} r={2.5} fill="#6e6d68" />
            <circle cx={px(hoverIdx + 1)} cy={py(lows95[hoverIdx])} r={2.5} fill="#6e6d68" />
          </g>
        )}

        {positionedLabels.map((e, i) => (
          <text
            key={i}
            x={px(n) + 10}
            y={e.y}
            fontFamily="IBM Plex Mono, monospace"
            fontSize="13"
            fill={e.color}
          >
            {e.label}
          </text>
        ))}

        <text x={px(0)} y={H - 8} textAnchor="start" fontFamily="IBM Plex Mono, monospace" fontSize="13" fill="#6e6d68">
          Last close
        </text>
        <text x={px(n)} y={H - 8} textAnchor="end" fontFamily="IBM Plex Mono, monospace" fontSize="13" fill="#6e6d68">
          {new Date(`${dates[n - 1]}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
        </text>
      </svg>

      {hoverIdx != null && (
        <div className="cone-tooltip" role="status">
          <span style={{ color: 'var(--accent)', fontWeight: 500 }}>Day {hoverIdx + 1} · {activeDate}</span>
          {moves[hoverIdx] != null && <span>1σ ±{Number(moves[hoverIdx]).toFixed(2)}%</span>}
          <span>80%: {money(lows[hoverIdx])} – {money(highs[hoverIdx])}</span>
          <span className="muted">95%: {money(lows95[hoverIdx])} – {money(highs95[hoverIdx])}</span>
        </div>
      )}
    </div>
  );
}
