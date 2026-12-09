import React, { useEffect, useRef, useState } from "react";

const shortMonth = new Intl.DateTimeFormat("id-ID", { month: "short", year: "2-digit", timeZone: "UTC" });
const mediumMonth = new Intl.DateTimeFormat("id-ID", { month: "short", year: "numeric", timeZone: "UTC" });
const compactMonth = new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });
const compactNumber = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

export function dashboardMonthLabel(month, short = false) {
  if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) return String(month || "");
  const date = new Date(`${month}-01T00:00:00Z`);
  if (short === "compact") return compactMonth.format(date);
  if (short === "medium") return mediumMonth.format(date);
  return (short ? shortMonth : longMonth).format(date);
}

export function niceScale(values, segments = 4) {
  const finite = values.filter((value) => Number.isFinite(value));
  const minVal = Math.min(0, ...finite);
  const maxVal = Math.max(0, ...finite);
  const span = maxVal - minVal;
  if (span <= 0) {
    const ticks = Array.from({ length: segments + 1 }, (_, index) => index);
    return { low: 0, high: segments, step: 1, ticks };
  }
  const rawStep = span / segments;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const candidates = [1, 2, 2.5, 4, 5, 8, 10];
  let step = magnitude * 10;
  for (const factor of candidates) {
    const candidate = factor * magnitude;
    const low = Math.floor(minVal / candidate) * candidate;
    const high = Math.ceil(maxVal / candidate) * candidate;
    if (Math.round((high - low) / candidate) <= segments) {
      step = candidate;
      break;
    }
  }
  const low = Math.floor(minVal / step) * step;
  const high = Math.max(low + step * segments, Math.ceil(maxVal / step) * step);
  const actualStep = (high - low) / segments;
  const ticks = Array.from({ length: segments + 1 }, (_, index) => {
    const value = low + actualStep * index;
    return Math.abs(value) < 1e-9 ? 0 : Math.round(value * 1e6) / 1e6;
  });
  return { low, high, step: actualStep, ticks };
}

function roundedBarPath(x, y, width, height, radius, downward = false) {
  const r = Math.min(radius, width / 2, height / 2);
  if (r <= 0.5) return `M${x},${y}h${width}v${height}h${-width}Z`;
  if (downward) {
    return `M${x},${y}h${width}v${height - r}a${r},${r} 0 0 1 ${-r},${r}h${-(width - 2 * r)}a${r},${r} 0 0 1 ${-r},${-r}Z`;
  }
  return `M${x},${y + r}a${r},${r} 0 0 1 ${r},${-r}h${width - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${height - r}h${-width}Z`;
}

export function DashboardTrend({ title, rows, series, format, unit, line = false, extra = null, currentMonth, resetKey = "" }) {
  const svgRef = useRef(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState(null);
  const signature = rows.map((row) => row.month).join("|") + series.map((item) => item.key).join("|");
  const animKey = resetKey ? `${resetKey}:${signature}` : signature;
  const [prevAnimKey, setPrevAnimKey] = useState(animKey);
  const currentActive = animKey === prevAnimKey ? active : null;
  if (animKey !== prevAnimKey) {
    setPrevAnimKey(animKey);
    if (active != null) setActive(null);
  }
  useEffect(() => {
    const measure = () => setWidth(Math.max(280, Math.round(svgRef.current?.getBoundingClientRect().width || 640)));
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (svgRef.current) observer?.observe(svgRef.current);
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  const values = rows.flatMap((row) => series.map((item) => row[item.key])).filter((value) => value != null);
  const { low, high, ticks } = niceScale(values, 4);
  const narrow = width < 440;
  const left = narrow ? 50 : 56, right = width - 10, top = 22, bottom = 226;
  const step = (right - left) / Math.max(1, rows.length);
  const x = (index) => left + step * (index + 0.5);
  const y = (value) => bottom - (value - low) / (high - low) * (bottom - top);
  const zero = y(0);
  const selected = currentActive == null ? null : rows[currentActive];
  const describe = (row) => `${dashboardMonthLabel(row.month)}${row.month === currentMonth ? ", bulan berjalan" : ""}: ${series.map((item) => `${item.label} ${format(row[item.key])}`).join(", ")}${extra ? `, ${extra.label} ${extra.format(row[extra.key])}` : ""}`;
  return <div className="dashboard-trend">
    <ul className="chart-legend" aria-label={`Legenda ${title}`}>{series.map((item, index) => <li key={item.key}><i className={`chart-color-${index}`} aria-hidden="true" /><span key={item.label} className="text-swap">{item.label}</span></li>)}</ul>
    <svg ref={svgRef} viewBox={`0 0 ${width} 264`} role="group" aria-label={`${title}, ${unit}`}>
      <text x={left} y={12} className="chart-unit">{unit}</text>
      {ticks.map((tick) => <g key={tick} aria-hidden="true">
        <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? "chart-zero" : "chart-gridline"} />
        <text x={left - 8} y={y(tick) + 4} textAnchor="end" className="chart-tick">{compactNumber.format(tick)}</text>
      </g>)}
      <line x1={left} x2={right} y1={zero} y2={zero} className="chart-zero" aria-hidden="true" />
      <g key={animKey} className="chart-series-layer">
        {line && series.map((item, seriesIndex) => <polyline key={item.key} pathLength={1} className={`chart-line chart-color-${seriesIndex}`} style={{ "--s": seriesIndex }} points={rows.map((row, index) => `${x(index)},${y(row[item.key])}`).join(" ")} aria-hidden="true" />)}
        {rows.map((row, index) => <g key={row.month} className="chart-point" style={{ "--i": index }} role="button" tabIndex={0} aria-label={describe(row)} aria-pressed={currentActive === index}
          onFocus={() => setActive(index)} onBlur={() => setActive(null)} onClick={() => setActive(index)} onMouseEnter={() => setActive(index)}
          onKeyDown={(event) => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); setActive(index); } else if (event.key === "Escape") setActive(null); }}>
          <rect className="chart-hit-area" x={left + step * index + 1} y={top} width={Math.max(1, step - 2)} height={bottom - top + 30} rx={6} />
          {series.map((item, seriesIndex) => {
            const value = row[item.key];
            if (value == null) return null;
            const color = value < 0 ? "chart-negative" : `chart-color-${seriesIndex}`;
            const barWidth = Math.min(30, step * 0.68 / series.length);
            const barX = x(index) - barWidth * series.length / 2 + barWidth * seriesIndex + 1;
            const barY = Math.min(zero, y(value));
            const barHeight = Math.max(value === 0 ? 1.5 : 3, Math.abs(zero - y(value)));
            const currentAccent = !line && series.length === 1 && row.month === currentMonth && value >= 0 ? " is-current" : "";
            return line ? <circle key={item.key} cx={x(index)} cy={y(value)} r={currentActive === index ? 5.5 : 4} className={`chart-dot ${color}`} />
              : <path key={item.key} d={roundedBarPath(barX, barY, Math.max(2, barWidth - 2), barHeight, 4, value < 0)} className={`chart-column ${color}${currentAccent}`} />;
          })}
          <text x={x(index)} y={bottom + 24} textAnchor="middle" className="chart-month">{dashboardMonthLabel(row.month, narrow ? "compact" : true)}{row.month === currentMonth ? "*" : ""}</text>
        </g>)}
      </g>
    </svg>
    <div className="chart-point-detail" role="status" aria-live="polite"><div key={selected ? `${animKey}:${selected.month}` : `summary:${rows.at(-1)?.month || ""}`} className="chart-point-detail-inner">{selected ? <><strong>{dashboardMonthLabel(selected.month)}{selected.month === currentMonth ? " · Bulan berjalan" : ""}</strong><dl>{series.map((item) => <div key={item.key}><dt>{item.label}</dt><dd>{format(selected[item.key])}</dd></div>)}{extra && <div><dt>{extra.label}</dt><dd>{extra.format(selected[extra.key])}</dd></div>}</dl></> : rows.length ? <span>Enam bulan hingga {dashboardMonthLabel(rows.at(-1)?.month)}{rows.some((row) => row.month === currentMonth) ? ". * Bulan berjalan." : "."}</span> : null}</div></div>
  </div>;
}

export function DashboardRanking({ rows, format, onSelect, resetKey }) {
  const [expanded, setExpanded] = useState(false);
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  const isExpanded = resetKey === prevResetKey ? expanded : false;
  if (resetKey !== prevResetKey) {
    setPrevResetKey(resetKey);
    if (expanded) setExpanded(false);
  }
  const visible = rows.slice(0, isExpanded ? 20 : 10);
  const negative = Math.max(0, ...visible.map((row) => -row.value));
  const positive = Math.max(0, ...visible.map((row) => row.value));
  const range = Math.max(1, negative + positive);
  const zero = negative / range * 100;
  return <>
    {visible.length ? <ol key={resetKey} className="dashboard-ranking">{visible.map((row, index) => <li key={row.id || row.label} style={{ "--i": index % 10 }}>
      <span className="ranking-position">{index + 1}</span>
      <div className="ranking-content"><div className="ranking-caption">{onSelect ? <button type="button" className="text-link" onClick={() => onSelect(row.id)}>{row.label}</button> : <span>{row.label}</span>}<strong className={row.value < 0 ? "negative-value" : ""}>{format(row.value)}</strong></div>
        <div className="ranking-track" aria-hidden="true"><i className="ranking-zero" style={{ left: `${zero}%` }} /><b className={row.value < 0 ? "negative" : ""} style={{ left: `${row.value < 0 ? zero - Math.abs(row.value) / range * 100 : zero}%`, width: `${Math.abs(row.value) / range * 100}%` }} /></div>
      </div>
    </li>)}</ol> : <p key={`empty:${resetKey || ""}`} className="empty-state text-swap">Tidak ada transaksi yang sesuai pada bulan ini.</p>}
    {rows.length > 10 && <button type="button" className="secondary ranking-more" aria-expanded={isExpanded} onClick={() => setExpanded(!isExpanded)}><span key={isExpanded ? "less" : `more:${rows.length}`} className="text-swap">{isExpanded ? "Tampilkan 10" : `Tampilkan ${rows.length}`}</span></button>}
  </>;
}

export function DashboardChartsGrid({ charts, month, currentMonth, periodKey, Table }) {
  return <section className="dashboard-chart-grid" aria-label="Grafik kinerja usaha">
    {charts.map((chart) => <details className="panel dashboard-chart" key={chart.id} data-chart={chart.id} aria-labelledby={`dashboard-${chart.id}-title`}>
      <summary className="dashboard-chart-summary"><h3 id={`dashboard-${chart.id}-title`}>{chart.title}</h3><span key={chart.series ? "6m" : month} className={chart.series ? "chart-period" : "chart-period text-swap"}>{chart.series ? "6 bulan" : dashboardMonthLabel(month, true)}</span></summary>
      <div className="dashboard-chart-body">
        {chart.description && <p key={chart.description} className="muted chart-description text-swap">{chart.description}</p>}
        {chart.rows == null ? <p key="unallocated" className="empty-state text-swap">Belum dialokasikan ke apotek.</p> : chart.series
          ? <DashboardTrend title={chart.title} rows={chart.rows} series={chart.series} format={chart.format} unit={chart.unit} line={chart.line} extra={chart.extra} currentMonth={currentMonth} resetKey={periodKey} />
          : <DashboardRanking rows={chart.rows} format={chart.format} onSelect={chart.onSelect} resetKey={periodKey} />}
        {chart.rows && <details className="chart-records"><summary>{chart.details || "Rincian angka"}</summary><Table paginate={false} headers={chart.headers} rows={chart.rows} render={chart.render || ((row) => [chart.onSelect ? <button type="button" className="text-link" onClick={() => chart.onSelect(row.id)}>{row.label}</button> : row.label, chart.format(row.value)])} /></details>}
      </div>
    </details>)}
  </section>;
}
