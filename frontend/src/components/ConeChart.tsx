import { useEffect, useRef } from 'react';

interface ConeChartProps {
  lastClose: number;
  lows: number[];
  highs: number[];
  lows95: number[];
  highs95: number[];
  dates: string[];
}

export function ConeChart({ lastClose, lows, highs, lows95, highs95, dates }: ConeChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    function draw() {
      const svg = svgRef.current;
      if (!svg) return;
      svg.innerHTML = '';
      const n = lows.length;
      if (!n) return;

      const W = Math.max(svg.clientWidth, 320);
      const H = svg.clientHeight || 240;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

      const padL = 64;
      const padR = 112;
      const padT = 14;
      const padB = 26;
      const mn = Math.min(lastClose, ...lows95);
      const mx = Math.max(lastClose, ...highs95);
      const span = mx - mn || lastClose * 0.02;
      const lo = mn - span * 0.06;
      const hi = mx + span * 0.06;
      const px = (i: number) => padL + (i / n) * (W - padL - padR);
      const py = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
      const NS = 'http://www.w3.org/2000/svg';

      const add = (tag: string, attrs: Record<string, string | number>, text?: string) => {
        const el = document.createElementNS(NS, tag);
        Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
        if (text != null) el.textContent = text;
        svg.appendChild(el);
      };

      const money = (v: number) => `$${v.toFixed(2)}`;
      const font = { style: 'font-family: var(--mono); font-size: 10px', fill: '#8f8c84' };

      for (let k = 0; k <= 4; k++) {
        const v = lo + (k / 4) * (hi - lo);
        add('line', { x1: padL, x2: W - padR, y1: py(v), y2: py(v), stroke: '#e2dfd7', 'stroke-width': 1 });
        add('text', { ...font, x: padL - 8, y: py(v) + 3, 'text-anchor': 'end' }, money(v));
      }

      const band = (los: number[], his: number[], fill: string) => {
        const upper = [lastClose, ...his].map((v, i) => `${px(i)},${py(v)}`);
        const lower = [lastClose, ...los].map((v, i) => `${px(i)},${py(v)}`).reverse();
        add('polygon', { points: [...upper, ...lower].join(' '), fill });
      };
      band(lows95, highs95, 'rgba(15,81,50,0.09)');
      band(lows, highs, 'rgba(15,81,50,0.22)');

      add('line', {
        x1: px(0), x2: px(n), y1: py(lastClose), y2: py(lastClose),
        stroke: '#111110', 'stroke-width': 1.5, 'stroke-dasharray': '5,4',
      });
      add('circle', { cx: px(0), cy: py(lastClose), r: 4, fill: '#0f5132', stroke: 'white', 'stroke-width': 1.5 });

      const endLabels = [
        { v: highs95[n - 1], label: `95% ${money(highs95[n - 1])}`, color: '#8f8c84' },
        { v: highs[n - 1], label: `80% ${money(highs[n - 1])}`, color: '#0f5132' },
        { v: lastClose, label: `Now ${money(lastClose)}`, color: '#111110' },
        { v: lows[n - 1], label: `80% ${money(lows[n - 1])}`, color: '#0f5132' },
        { v: lows95[n - 1], label: `95% ${money(lows95[n - 1])}`, color: '#8f8c84' },
      ];
      let prevY = -Infinity;
      endLabels.forEach((e) => {
        const y = Math.max(py(e.v) + 3, prevY + 12);
        prevY = y;
        add('text', { ...font, fill: e.color, x: px(n) + 8, y }, e.label);
      });

      const dateLabel = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      add('text', { ...font, x: px(0), y: H - 6, 'text-anchor': 'start' }, 'Last close');
      add('text', { ...font, x: px(n), y: H - 6, 'text-anchor': 'end' }, dateLabel(dates[n - 1]));
    }

    draw();
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  }, [lastClose, lows, highs, lows95, highs95, dates]);

  return <svg ref={svgRef} style={{ width: '100%', height: 240, display: 'block' }} />;
}
