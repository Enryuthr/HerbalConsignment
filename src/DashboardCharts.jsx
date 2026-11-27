import React, { useEffect, useRef, useState } from "react";

const shortMonth = new Intl.DateTimeFormat("id-ID", { month: "short", year: "2-digit", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });
const compactNumber = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

export function dashboardMonthLabel(month, short = false) {
  return (short ? shortMonth : longMonth).format(new Date(`${month}-01T00:00:00Z`));
}

export function DashboardTrend({ title, rows, series, format, unit, line = false, extra = null, currentMonth }) {
  const svgRef = useRef(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState(null);
  const signature = rows.map((row) => row.month).join("|") + series.map((item) => item.key).join("|");
  useEffect(() => setActive(null), [signature]);
  useEffect(() => {
    const measure = () => setWidth(Math.max(280, Math.round(svgRef.current?.getBoundingClientRect().width || 640)));
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (svgRef.current) observer?.observe(svgRef.current);
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  const values = rows.flatMap((row) => series.map((item) => row[item.key])).filter((value) => value != null);
  const low = Math.floor(Math.min(0, ...values) / 4) * 4;
  const high = Math.max(low === 0 ? 4 : 0, Math.ceil(Math.max(0, ...values) / 4) * 4);
  const left = 54, right = width - 12, top = 22, bottom = 226;
  const step = (right - left) / Math.max(1, rows.length);
  const x = (index) => left + step * (index + 0.5);
  const y = (value) => bottom - (value - low) / (high - low) * (bottom - top);
  const zero = y(0);
  const selected = active == null ? null : rows[active];
  const describe = (row) => `${dashboardMonthLabel(row.month)}${row.month === currentMonth ? ", bulan berjalan" : ""}: ${series.map((item) => `${item.label} ${format(row[item.key])}`).join(", ")}${extra ? `, ${extra.label} ${extra.format(row[extra.key])}` : ""}`;
  return <div className="dashboard-trend">
    <ul className="chart-legend" aria-label={`Legenda ${title}`}>{series.map((item, index) => <li key={item.key}><i className={`chart-color-${index}`} /><span>{item.label}</span></li>)}</ul>
    <svg ref={svgRef} viewBox={`0 0 ${width} 264`} role="group" aria-label={`${title}, ${unit}`}>
      <text x={left} y={12} className="chart-unit">{unit}</text>
      {Array.from({ length: 5 }, (_, index) => low + (high - low) * index / 4).map((tick) => <g key={tick} aria-hidden="true">
        <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? "chart-zero" : "chart-gridline"} />
        <text x={left - 8} y={y(tick) + 4} textAnchor="end" className="chart-tick">{compactNumber.format(tick)}</text>
      </g>)}
      <line x1={left} x2={right} y1={zero} y2={zero} className="chart-zero" aria-hidden="true" />
      {line && series.map((item, seriesIndex) => <polyline key={item.key} className={`chart-line chart-color-${seriesIndex}`} points={rows.map((row, index) => `${x(index)},${y(row[item.key])}`).join(" ")} aria-hidden="true" />)}
      {rows.map((row, index) => <g key={row.month} className="chart-point" role="button" tabIndex={0} aria-label={describe(row)} aria-pressed={active === index}
        onFocus={() => setActive(index)} onBlur={() => setActive(null)} onClick={() => setActive(index)} onMouseEnter={() => setActive(index)}
        onKeyDown={(event) => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); setActive(index); } else if (event.key === "Escape") setActive(null); }}>
        <rect className="chart-hit-area" x={left + step * index + 1} y={top} width={step - 2} height={bottom - top + 30} rx={4} />
        {series.map((item, seriesIndex) => {
          const value = row[item.key];
          if (value == null) return null;
          const color = value < 0 ? "chart-negative" : `chart-color-${seriesIndex}`;
          const barWidth = Math.min(28, step * 0.7 / series.length);
          return line ? <circle key={item.key} cx={x(index)} cy={y(value)} r={active === index ? 5 : 3.5} className={`chart-dot ${color}`} />
            : <rect key={item.key} x={x(index) - barWidth * series.length / 2 + barWidth * seriesIndex + 1} y={Math.min(zero, y(value))} width={Math.max(1, barWidth - 2)} height={Math.max(value === 0 ? 1 : 2, Math.abs(zero - y(value)))} rx={2} className={`chart-column ${color}`} />;
        })}
        <text x={x(index)} y={bottom + 24} textAnchor="middle" className="chart-month">{dashboardMonthLabel(row.month, true)}{row.month === currentMonth ? "*" : ""}</text>
      </g>)}
    </svg>
    <div className="chart-point-detail" role="status" aria-live="polite">{selected ? <><strong>{dashboardMonthLabel(selected.month)}{selected.month === currentMonth ? " · Bulan berjalan" : ""}</strong><dl>{series.map((item) => <div key={item.key}><dt>{item.label}</dt><dd>{format(selected[item.key])}</dd></div>)}{extra && <div><dt>{extra.label}</dt><dd>{extra.format(selected[extra.key])}</dd></div>}</dl></> : <span>Enam bulan hingga {dashboardMonthLabel(rows.at(-1).month)}{rows.some((row) => row.month === currentMonth) ? ". * Bulan berjalan." : "."}</span>}</div>
  </div>;
}

export function DashboardRanking({ rows, format, onSelect, resetKey }) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setExpanded(false), [resetKey]);
  const visible = rows.slice(0, expanded ? 20 : 10);
  const negative = Math.max(0, ...visible.map((row) => -row.value));
  const positive = Math.max(0, ...visible.map((row) => row.value));
  const range = Math.max(1, negative + positive);
  const zero = negative / range * 100;
  return <>
    {visible.length ? <ol className="dashboard-ranking">{visible.map((row, index) => <li key={row.id || row.label}>
      <span className="ranking-position">{index + 1}</span>
      <div className="ranking-content"><div className="ranking-caption">{onSelect ? <button type="button" className="text-link" onClick={() => onSelect(row.id)}>{row.label}</button> : <span>{row.label}</span>}<strong className={row.value < 0 ? "negative-value" : ""}>{format(row.value)}</strong></div>
        <div className="ranking-track" aria-hidden="true"><i className="ranking-zero" style={{ left: `${zero}%` }} /><b className={row.value < 0 ? "negative" : ""} style={{ left: `${row.value < 0 ? zero - Math.abs(row.value) / range * 100 : zero}%`, width: `${Math.abs(row.value) / range * 100}%` }} /></div>
      </div>
    </li>)}</ol> : <p className="empty-state">Tidak ada transaksi yang sesuai pada bulan ini.</p>}
    {rows.length > 10 && <button type="button" className="secondary ranking-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Tampilkan 10" : `Tampilkan ${rows.length}`}</button>}
  </>;
}
