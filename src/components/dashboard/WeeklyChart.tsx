import { useId, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../lib/motion';
import { firstTime, gsap, useGSAP } from '../../motion/gsap-core';
import type { WeeklyCount } from '../../../shared/types';
import { formatPlainDate } from '../../lib/dates';
import { plural } from '../../lib/format';

/**
 * Bookings per week, last 8 weeks. One series, so no legend; the title names it. The current
 * (partial) week is amber and labelled, the busiest week carries its value, every bar has a
 * hover tooltip, and a text summary plus a table view carry the same data for everyone.
 */
export function WeeklyChart({ data }: { data: WeeklyCount[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const titleId = useId();
  const tableId = useId();
  const svgRef = useRef<SVGSVGElement>(null);

  // Bars grow from the baseline once per visit, staggered left to right.
  useGSAP(
    () => {
      if (!svgRef.current || prefersReducedMotion() || !firstTime('weekly-chart')) return;
      gsap.from(svgRef.current.querySelectorAll('[data-bar]'), {
        scaleY: 0,
        transformOrigin: '50% 100%',
        duration: 0.7,
        ease: 'expo.out',
        stagger: 0.05,
        delay: 0.1,
      });
      gsap.from(svgRef.current.querySelectorAll('[data-bar-value]'), { autoAlpha: 0, duration: 0.3, delay: 0.55 });
    },
    { scope: svgRef },
  );

  const W = 320;
  const H = 168;
  const pad = { top: 22, right: 4, bottom: 24, left: 24 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const max = Math.max(4, ...data.map((d) => d.count));
  const niceMax = Math.ceil(max / 4) * 4;
  const ticks = [0, niceMax / 2, niceMax];
  const slot = plotW / data.length;
  const barW = Math.min(26, slot - 8);
  const y = (v: number) => pad.top + plotH - (v / niceMax) * plotH;
  const busiest = data.reduce((best, d, i) => (d.count > (data[best]?.count ?? -1) ? i : best), 0);
  const current = data.length - 1;
  const total = data.reduce((n, d) => n + d.count, 0);
  const label = (d: WeeklyCount) => formatPlainDate(d.weekStart, { month: 'short', day: 'numeric' });
  // Axis labels name the month only where it changes, so eight labels fit without colliding.
  const axisLabel = (i: number) => {
    const d = data[i]!;
    const prev = data[i - 1];
    return i === 0 || prev?.weekStart.slice(5, 7) !== d.weekStart.slice(5, 7) ? label(d) : String(Number(d.weekStart.slice(8, 10)));
  };

  const summary =
    total === 0
      ? 'No bookings in the last 8 weeks yet.'
      : busiest === current
        ? `${plural(total, 'booking')} in the last 8 weeks. This week is the busiest so far, with ${data[current]!.count}.`
        : `${plural(total, 'booking')} in the last 8 weeks. Busiest was the week of ${label(data[busiest]!)} with ${data[busiest]!.count}. This week so far: ${data[current]!.count}.`;

  return (
    <figure className="m-0">
      <figcaption className="mb-1 flex items-baseline justify-between gap-3">
        <span id={titleId} className="font-bold">
          Bookings per week
        </span>
        <button
          type="button"
          onClick={() => setShowTable((s) => !s)}
          aria-expanded={showTable}
          aria-controls={tableId}
          className="text-[0.8125rem] font-semibold text-juniper underline-offset-2 hover:underline"
        >
          {showTable ? 'Show chart' : 'Show as table'}
        </button>
      </figcaption>
      <p className="mb-3 text-[0.8125rem] text-ink-muted">{summary}</p>

      {showTable ? (
        <table id={tableId} className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-ink-muted">
              <th scope="col" className="py-1.5 font-semibold">
                Week of
              </th>
              <th scope="col" className="py-1.5 text-right font-semibold">
                Bookings
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map((d, i) => (
              <tr key={d.weekStart} className="border-b border-line/70">
                <td className="py-1.5">
                  {label(d)}
                  {i === current && ' (this week)'}
                </td>
                <td className="py-1.5 text-right tabular-nums">{d.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" aria-hidden="true" onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#c3c2b7' : '#e1e0d9'} strokeWidth={1} />
                <text x={pad.left - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="#6b7280" className="tabular-nums">
                  {t}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const x = pad.left + slot * i + (slot - barW) / 2;
              const top = y(d.count);
              const h = pad.top + plotH - top;
              const r = Math.min(4, h / 2);
              const fill = i === current ? '#f2a93b' : '#1f5f4a';
              const showValue = i === busiest || i === current;
              return (
                <g key={d.weekStart} onMouseEnter={() => setHover(i)}>
                  <rect x={pad.left + slot * i} y={pad.top} width={slot} height={plotH} fill="transparent" />
                  {h > 0 && (
                    <path
                      data-bar
                      d={`M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${top + h} Z`}
                      fill={fill}
                      opacity={hover === null || hover === i ? 1 : 0.55}
                    />
                  )}
                  {showValue && d.count > 0 && (
                    <text data-bar-value x={x + barW / 2} y={top - 6} textAnchor="middle" fontSize="11" fontWeight="700" fill="#111827" className="tabular-nums">
                      {d.count}
                    </text>
                  )}
                  <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize="10" fill={i === current ? '#111827' : '#6b7280'} fontWeight={i === current ? 700 : 400}>
                    {i === current ? 'This wk' : axisLabel(i)}
                  </text>
                </g>
              );
            })}
          </svg>
          {hover !== null && data[hover] && (
            <div
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-ink px-2.5 py-1.5 text-xs font-semibold text-white shadow-lg"
              style={{ left: `${((pad.left + slot * hover + slot / 2) / W) * 100}%`, top: `${(y(data[hover].count) / H) * 100}%` }}
            >
              Week of {label(data[hover])}: {plural(data[hover].count, 'booking')}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}
