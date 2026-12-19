import { useEffect, useRef, useState, type ReactNode } from "react";

/* Colours: one blue for the measured series, a neutral grey for the comparison,
   and the validated categorical slots for channel stacks (see PR notes). */
export const SERIES_BLUE = "#257de0";
export const COMPARE_GREY = "#8b95a1";
export const CATEGORICAL = ["#257de0", "#f47230", "#00b894", "#f2a600"];
export const OTHER_GREY = "#c4cad3";
const GRID = "#eef1f5";
const AXIS_TEXT = "#8b95a1";

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= value / 4) ?? 10;
  return Math.ceil(value / (step * power)) * step * power;
}

export type LineSeries = { name: string; values: Array<number | null>; color: string; dashed?: boolean; width?: number };
export type ChartMarker = { index: number; n: number; title: string };

function Tooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(x + 12, 0), Math.max(0, width - 200));
  return (
    <div className="tkp-tip" style={{ left }}>
      {children}
    </div>
  );
}

/**
 * Line chart with optional expected-range band, forecast region and numbered
 * event markers. Hovering shows a crosshair and every series' value.
 */
export function LineChart({
  labels,
  tips,
  series,
  band,
  forecastFrom,
  markers = [],
  highlight,
  onMarker,
  height = 280,
  format = (v) => Math.round(v).toLocaleString("en-US"),
  ariaLabel
}: {
  labels: string[];
  tips?: string[];
  series: LineSeries[];
  band?: { low: number[]; high: number[] };
  forecastFrom?: number | null;
  markers?: ChartMarker[];
  highlight?: number | null;
  onMarker?: (n: number) => void;
  height?: number;
  format?: (value: number) => string;
  ariaLabel: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const side = { right: 12, bottom: 28, left: 48 };
  const n = labels.length;
  const values = series.flatMap((s) => s.values.filter((v): v is number => v != null)).concat(band ? band.high : []);
  const max = niceMax(Math.max(1, ...values));
  const innerW = Math.max(10, width - side.left - side.right);
  // Markers that would overlap are lifted onto a second or third row.
  const markerRows = new Map<number, number>();
  let lastX = -Infinity;
  let row = 0;
  [...markers].sort((a, b) => a.index - b.index).forEach((m) => {
    const mx = n <= 1 ? 0 : (m.index / (n - 1)) * innerW;
    row = mx - lastX < 22 ? (row + 1) % 3 : 0;
    if (row === 0) lastX = mx;
    markerRows.set(m.n, row);
  });
  const maxRow = Math.max(0, ...markerRows.values());
  const lift = (m: ChartMarker) => (markerRows.get(m.n) ?? 0) * 20;
  const pad = { ...side, top: markers.length ? 30 + maxRow * 20 : 12 };
  const innerH = height - pad.top - pad.bottom;
  const x = (i: number) => pad.left + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v: number) => pad.top + innerH - (v / max) * innerH;
  const path = (vals: Array<number | null>) => {
    let d = "";
    let open = false;
    vals.forEach((v, i) => {
      if (v == null) {
        open = false;
        return;
      }
      d += `${open ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      open = true;
    });
    return d;
  };
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 90))));
  // Sparse labels (blank for most points) are already thinned by the caller: show them all.
  const sparse = labels.some((l) => l === "");


  function onMove(event: React.MouseEvent<SVGRectElement>) {
    const box = (event.currentTarget as SVGRectElement).getBoundingClientRect();
    const rel = event.clientX - box.left;
    const i = n <= 1 ? 0 : Math.round((rel / box.width) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  }

  return (
    <div className="tkp-chart" ref={ref} style={{ height }}>
      {width > 0 ? (
        <svg width={width} height={height} role="img" aria-label={ariaLabel}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={GRID} />
              <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={AXIS_TEXT}>
                {format(t)}
              </text>
            </g>
          ))}
          {forecastFrom != null && forecastFrom < n ? (
            <rect x={x(forecastFrom)} y={pad.top} width={Math.max(0, x(n - 1) - x(forecastFrom))} height={innerH} fill="#f4f6fa" />
          ) : null}
          {band ? (
            <path
              d={`${band.high.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("")}${band.low
                .map((v, i) => `L${x(band.low.length - 1 - i)},${y(band.low[band.low.length - 1 - i])}`)
                .join("")}Z`}
              fill="rgba(37, 125, 224, 0.12)"
            />
          ) : null}
          {series.map((s) => (
            <path
              key={s.name}
              d={path(s.values)}
              fill="none"
              stroke={s.color}
              strokeWidth={s.width ?? 2}
              strokeDasharray={s.dashed ? "4 4" : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {markers.map((m) => (
            <g
              key={m.n}
              className={`tkp-marker${highlight === m.n ? " is-on" : ""}`}
              onClick={() => onMarker?.(m.n)}
              role="button"
              aria-label={`Event ${m.n}: ${m.title}`}
            >
              <title>{`${m.n}. ${m.title}`}</title>
              <line x1={x(m.index)} x2={x(m.index)} y1={pad.top - 4 - lift(m)} y2={pad.top + innerH} stroke={highlight === m.n ? "#1f2a44" : "#c4cad3"} strokeDasharray="3 3" />
              <circle cx={x(m.index)} cy={pad.top - 14 - lift(m)} r={9} fill={highlight === m.n ? "#1f2a44" : "#fff"} stroke="#1f2a44" strokeWidth={1.5} />
              <text x={x(m.index)} y={pad.top - 10 - lift(m)} textAnchor="middle" fontSize="10" fontWeight="700" fill={highlight === m.n ? "#fff" : "#1f2a44"}>
                {m.n}
              </text>
            </g>
          ))}
          {labels.map((label, i) =>
            label !== "" && (sparse || i % labelEvery === 0 || i === n - 1) ? (
              <text key={`${label}-${i}`} x={x(i)} y={height - 8} textAnchor={i === 0 && !sparse ? "start" : i === n - 1 && !sparse ? "end" : "middle"} fontSize="11" fill={AXIS_TEXT}>
                {label}
              </text>
            ) : null
          )}
          {hover != null ? (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + innerH} stroke="#9aa4af" />
              {series.map((s) =>
                s.values[hover] != null ? (
                  <circle key={s.name} cx={x(hover)} cy={y(s.values[hover] as number)} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />
                ) : null
              )}
            </g>
          ) : null}
          <rect
            x={pad.left}
            y={pad.top}
            width={innerW}
            height={innerH}
            fill="transparent"
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
          />
        </svg>
      ) : null}
      {hover != null && width > 0 ? (
        <Tooltip x={x(hover)} width={width}>
          <b>{tips?.[hover] ?? labels[hover]}</b>
          {series.map((s) =>
            s.values[hover] != null ? (
              <span key={s.name}>
                <i style={{ background: s.color }} />
                {s.name}
                <em>{format(s.values[hover] as number)}</em>
              </span>
            ) : null
          )}
          {band ? (
            <span>
              <i style={{ background: "rgba(37, 125, 224, 0.25)" }} />
              Expected range
              <em>
                {format(band.low[hover])}–{format(band.high[hover])}
              </em>
            </span>
          ) : null}
        </Tooltip>
      ) : null}
    </div>
  );
}

/** Stacked weekly bars, one colour per channel, with a 2px gap between segments. */
export function StackedBars({
  labels,
  keys,
  colors,
  rows,
  height = 240,
  ariaLabel
}: {
  labels: string[];
  keys: string[];
  colors: string[];
  rows: Array<Record<string, number>>;
  height?: number;
  ariaLabel: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { top: 8, right: 8, bottom: 26, left: 40 };
  const totals = rows.map((r) => keys.reduce((s, k) => s + (r[k] ?? 0), 0));
  const max = niceMax(Math.max(1, ...totals));
  const innerW = Math.max(10, width - pad.left - pad.right);
  const innerH = height - pad.top - pad.bottom;
  const slot = innerW / Math.max(1, rows.length);
  const barW = Math.min(40, slot * 0.6);
  const y = (v: number) => (v / max) * innerH;

  return (
    <div className="tkp-chart" ref={ref} style={{ height }}>
      {width > 0 ? (
        <svg width={width} height={height} role="img" aria-label={ariaLabel}>
          {[0, 0.5, 1].map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={pad.top + innerH - y(t * max)} y2={pad.top + innerH - y(t * max)} stroke={GRID} />
              <text x={pad.left - 8} y={pad.top + innerH - y(t * max) + 4} textAnchor="end" fontSize="11" fill={AXIS_TEXT}>
                {Math.round(t * max).toLocaleString("en-US")}
              </text>
            </g>
          ))}
          {rows.map((row, i) => {
            let acc = 0;
            const cx = pad.left + slot * i + (slot - barW) / 2;
            return (
              <g key={labels[i]} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <rect x={pad.left + slot * i} y={pad.top} width={slot} height={innerH} fill={hover === i ? "#f4f6fa" : "transparent"} />
                {keys.map((k, j) => {
                  const h = y(row[k] ?? 0);
                  const top = pad.top + innerH - acc - h;
                  acc += h;
                  const isTop = j === keys.length - 1;
                  return (
                    <rect
                      key={k}
                      x={cx}
                      y={top + (j === 0 ? 0 : 1)}
                      width={barW}
                      height={Math.max(0, h - (j === 0 ? 0 : 2))}
                      rx={isTop ? 3 : 0}
                      fill={colors[j]}
                    />
                  );
                })}
                {i % Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(innerW / 80)))) === 0 ? (
                  <text x={cx + barW / 2} y={height - 8} textAnchor="middle" fontSize="11" fill={AXIS_TEXT}>
                    {labels[i].split(" – ")[0]}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      ) : null}
      {hover != null && width > 0 ? (
        <Tooltip x={pad.left + slot * hover + slot / 2} width={width}>
          <b>Week of {labels[hover]}</b>
          {[...keys].reverse().map((k) => (
            <span key={k}>
              <i style={{ background: colors[keys.indexOf(k)] }} />
              {k}
              <em>{(rows[hover][k] ?? 0).toLocaleString("en-US")}</em>
            </span>
          ))}
        </Tooltip>
      ) : null}
    </div>
  );
}

export function Legend({ items }: { items: Array<{ label: string; color: string; dashed?: boolean; band?: boolean }> }) {
  return (
    <div className="tkp-legend">
      {items.map((item) => (
        <span key={item.label}>
          {item.dashed ? (
            <svg width="16" height="6" aria-hidden>
              <path d="M0 3h16" stroke={item.color} strokeWidth="2" strokeDasharray="3 3" />
            </svg>
          ) : (
            <i style={{ background: item.color, opacity: item.band ? 0.3 : 1 }} />
          )}
          {item.label}
        </span>
      ))}
    </div>
  );
}

/** Sequential single-hue ramp for the heatmap, light to dark blue. */
const RAMP = ["#e8f1fd", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"];
export function rampColor(t: number): string {
  return RAMP[Math.max(0, Math.min(RAMP.length - 1, Math.floor(t * RAMP.length)))];
}
