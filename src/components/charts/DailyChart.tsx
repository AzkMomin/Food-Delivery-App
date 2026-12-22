// One measure per day, as columns. Hover, tap or use the arrow keys for values.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { formatDay } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';

export interface DailyPoint {
  date: string;
  value: number;
}

const HEIGHT = 220;
const PAD = { top: 10, right: 6, bottom: 24, left: 52 };

/** Round tick values that cover the data: 0, 500, 1,000 … */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) max = min + 1;
  const raw = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
  const ticks = [];
  for (let t = Math.floor(min / step) * step; t <= max + step * 0.999; t += step) ticks.push(Math.round(t * 1000) / 1000);
  return ticks;
}

function column(x: number, width: number, zero: number, end: number) {
  const height = Math.abs(end - zero);
  const r = Math.min(4, width / 2, height);
  if (end <= zero) {
    return `M${x},${zero}V${end + r}q0,${-r} ${r},${-r}h${width - 2 * r}q${r},0 ${r},${r}V${zero}Z`;
  }
  return `M${x},${zero}V${end - r}q0,${r} ${r},${r}h${width - 2 * r}q${r},0 ${r},${-r}V${zero}Z`;
}

export function DailyChart({
  data,
  label,
  format,
  formatAxis,
}: {
  data: DailyPoint[];
  label: string;
  format: (value: number) => string;
  formatAxis: (value: number) => string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const titleId = useId();

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry!.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [asTable]);

  const values = data.map((d) => d.value);
  const empty = values.every((value) => value === 0);
  const ticks = empty ? [0] : niceTicks(Math.min(0, ...values), Math.max(0, ...values));
  const low = ticks[0]!;
  const high = empty ? 1 : ticks.at(-1)!;
  const plotWidth = Math.max(0, width - PAD.left - PAD.right);
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const y = (value: number) => PAD.top + plotHeight * (1 - (value - low) / (high - low));
  const band = plotWidth / Math.max(1, data.length);
  const barWidth = Math.max(1, Math.min(24, band >= 4 ? band - 2 : band * 0.75));
  const labelEvery = Math.max(1, Math.ceil(56 / Math.max(1, band)));
  const current = active === null ? null : data[active];

  function onKey(event: KeyboardEvent) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    setActive((index) => {
      const next = (index ?? data.length) + (event.key === 'ArrowLeft' ? -1 : 1);
      return Math.min(data.length - 1, Math.max(0, next));
    });
  }

  return (
    <figure className="chart">
      <figcaption>
        <strong id={titleId}>{label}</strong>
        <button type="button" className="link-button" onClick={() => setAsTable((v) => !v)}>
          {asTable ? t('Show chart') : t('Show table')}
        </button>
      </figcaption>
      {asTable ? (
        <div className="chart-table">
          <table>
            <thead>
              <tr>
                <th scope="col">{t('Day')}</th>
                <th scope="col">{label}</th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={d.date}>
                  <td>{formatDay(d.date)}</td>
                  <td>{format(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className="chart-frame"
          ref={frame}
          tabIndex={0}
          role="group"
          aria-labelledby={titleId}
          aria-roledescription="chart"
          onKeyDown={onKey}
          onPointerLeave={(event) => {
            // A finger "leaves" the moment it lifts, so a tap keeps its value on screen.
            if (event.pointerType !== 'touch') setActive(null);
          }}
          onBlur={() => setActive(null)}
        >
          {width > 0 && (
            <svg width={width} height={HEIGHT} aria-hidden="true">
              {ticks.map((tick) => (
                <g key={tick}>
                  <line x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? 'axis-line' : 'grid-line'} />
                  <text x={PAD.left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
                    {formatAxis(tick)}
                  </text>
                </g>
              ))}
              {empty && (
                <text x={PAD.left + plotWidth / 2} y={PAD.top + plotHeight / 2} textAnchor="middle">
                  {t('Nothing in this period yet')}
                </text>
              )}
              {data.map((d, index) => {
                const x = PAD.left + index * band + (band - barWidth) / 2;
                const showLabel = (data.length - 1 - index) % labelEvery === 0;
                return (
                  <g key={d.date}>
                    {d.value !== 0 && (
                      <path
                        d={column(x, barWidth, y(0), y(d.value))}
                        className={`bar ${d.value < 0 ? 'negative' : ''} ${index === active ? 'active' : ''}`}
                      />
                    )}
                    <rect
                      x={PAD.left + index * band}
                      y={PAD.top}
                      width={band}
                      height={plotHeight}
                      fill="transparent"
                      onPointerEnter={() => setActive(index)}
                      onPointerDown={() => setActive(index)}
                    />
                    {showLabel && (
                      <text x={Math.min(width - 20, x + barWidth / 2)} y={HEIGHT - 6} textAnchor="middle">
                        {formatDay(d.date)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          )}
          {current && width > 0 && (
            <div
              className="chart-tip"
              style={{
                left: Math.min(width - 60, Math.max(60, PAD.left + (active! + 0.5) * band)),
                top: Math.min(y(current.value), y(0)),
              }}
            >
              <strong>{format(current.value)}</strong>
              <span>{formatDay(current.date)}</span>
            </div>
          )}
          <span className="sr-only" aria-live="polite">
            {current ? `${formatDay(current.date)}: ${format(current.value)}` : ''}
          </span>
        </div>
      )}
    </figure>
  );
}
