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
  const lastActiveIndexRef = useRef(null);
  const prevActiveRef = useRef({ key: "", index: null });
  const detailDirRef = useRef("");
  const glideRef = useRef(false);
  const [width, setWidth] = useState(640);
  const [hovered, setHovered] = useState(null);
  const [focused, setFocused] = useState(null);
  const [pinned, setPinned] = useState(null);
  const signature = rows.map((row) => row.month).join("|") + series.map((item) => item.key).join("|");
  const animKey = resetKey ? `${resetKey}:${signature}` : signature;
  const [prevAnimKey, setPrevAnimKey] = useState(animKey);
  const active = hovered ?? focused ?? pinned;
  const currentActive = animKey === prevAnimKey ? active : null;
  if (animKey !== prevAnimKey) {
    setPrevAnimKey(animKey);
    if (hovered != null) setHovered(null);
    if (focused != null) setFocused(null);
    if (pinned != null) setPinned(null);
  }
  if (prevActiveRef.current.key !== animKey) {
    detailDirRef.current = "";
    glideRef.current = false;
    prevActiveRef.current = { key: animKey, index: currentActive };
  } else if (prevActiveRef.current.index !== currentActive) {
    const prevIdx = prevActiveRef.current.index;
    detailDirRef.current = prevIdx != null && currentActive != null ? (currentActive > prevIdx ? "next" : "prev") : "";
    glideRef.current = prevIdx != null && currentActive != null;
    prevActiveRef.current = { key: animKey, index: currentActive };
  }
  const detailDir = detailDirRef.current;
  const shouldGlide = glideRef.current && currentActive != null;
  const togglePin = (index) => {
    if (pinned === index) {
      setPinned(null);
      setHovered(null);
    } else {
      setPinned(index);
    }
  };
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
  if (currentActive != null && rows[currentActive]) {
    lastActiveIndexRef.current = currentActive;
  } else if (lastActiveIndexRef.current != null && lastActiveIndexRef.current >= rows.length) {
    lastActiveIndexRef.current = rows.length ? rows.length - 1 : null;
  }
  const anchorIndex = currentActive != null && rows[currentActive] ? currentActive : (lastActiveIndexRef.current ?? 0);
  const crosshairX = rows.length ? x(anchorIndex) : left;
  const bandX = rows.length ? left + step * anchorIndex + 1 : left;
  const titleSlug = String(title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
  const gradPrefix = `cg-${titleSlug || "t"}-${series.map((item) => item.key.replace(/[^a-z0-9]/gi, "")).join("-") || "s"}`;
  const selected = currentActive == null ? null : rows[currentActive];
  const describe = (row) => `${dashboardMonthLabel(row.month)}${row.month === currentMonth ? ", bulan berjalan" : ""}: ${series.map((item) => `${item.label} ${format(row[item.key])}`).join(", ")}${extra ? `, ${extra.label} ${extra.format(row[extra.key])}` : ""}`;
  return <div className="dashboard-trend">
    <ul className="chart-legend" aria-label={`Legenda ${title}`}>{series.map((item, index) => <li key={item.key}><i className={`chart-color-${index}`} aria-hidden="true" /><span key={item.label} className="text-swap">{item.label}</span></li>)}</ul>
    <svg ref={svgRef} viewBox={`0 0 ${width} 264`} role="group" aria-label={`${title}, ${unit}`} onMouseLeave={() => setHovered(null)}>
      {line && rows.length > 1 && <defs>{series.map((item, seriesIndex) => <linearGradient key={item.key} id={`${gradPrefix}-${seriesIndex}`} className={`chart-color-${seriesIndex}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity="0.16" /><stop offset="100%" stopColor="currentColor" stopOpacity="0.01" /></linearGradient>)}</defs>}
      <text x={left} y={12} className="chart-unit">{unit}</text>
      {ticks.map((tick, tickIndex) => <g key={tick} className="chart-grid-row" style={{ "--g": tickIndex }} aria-hidden="true">
        <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? "chart-zero" : "chart-gridline"} />
        <text x={left - 8} y={y(tick) + 4} textAnchor="end" className="chart-tick">{compactNumber.format(tick)}</text>
      </g>)}
      <line x1={left} x2={right} y1={zero} y2={zero} className="chart-zero" aria-hidden="true" />
      {rows.length > 0 && <rect x={0} y={top} width={Math.max(1, step - 2)} height={bottom - top + 30} rx={6} className="chart-active-band" data-visible={currentActive != null ? "true" : undefined} data-glide={shouldGlide ? "true" : undefined} style={{ transform: `translateX(${bandX}px)` }} aria-hidden="true" />}
      {rows.length > 0 && <line x1={0} x2={0} y1={top} y2={bottom} className="chart-crosshair" data-visible={currentActive != null ? "true" : undefined} data-glide={shouldGlide ? "true" : undefined} style={{ transform: `translateX(${crosshairX}px)` }} aria-hidden="true" />}
      <g key={animKey} className="chart-series-layer" data-has-active={currentActive != null ? "true" : undefined}>
        {line && rows.length > 1 && series.map((item, seriesIndex) => {
          if (!rows.every((row) => Number.isFinite(row[item.key]))) return null;
          const lineCoords = rows.map((row, index) => `${x(index)},${y(row[item.key])}`);
          const areaPoints = `${x(0)},${zero} ${lineCoords.join(" ")} ${x(rows.length - 1)},${zero}`;
          return <polygon key={`area-${item.key}`} className={`chart-area chart-color-${seriesIndex}`} style={{ "--s": seriesIndex, fill: `url(#${gradPrefix}-${seriesIndex})` }} points={areaPoints} aria-hidden="true" />;
        })}
        {line && series.map((item, seriesIndex) => <polyline key={item.key} pathLength={1} className={`chart-line chart-color-${seriesIndex}`} style={{ "--s": seriesIndex }} points={rows.map((row, index) => `${x(index)},${y(row[item.key])}`).join(" ")} aria-hidden="true" />)}
        {rows.map((row, index) => <g key={row.month} className="chart-point" style={{ "--i": index }} role="button" tabIndex={0} aria-label={describe(row)} aria-pressed={currentActive === index}
          onFocus={() => setFocused(index)} onBlur={() => setFocused(null)} onClick={() => togglePin(index)} onMouseEnter={() => setHovered(index)}
          onKeyDown={(event) => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); togglePin(index); } else if (event.key === "Escape") { setPinned(null); setHovered(null); setFocused(null); } }}>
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
            return line ? <React.Fragment key={item.key}>
              {currentActive === index && <circle cx={x(index)} cy={y(value)} r={9} className={`chart-dot-halo ${color}`} aria-hidden="true" />}
              <circle cx={x(index)} cy={y(value)} r={currentActive === index ? 5.5 : 4} className={`chart-dot ${color}`} />
            </React.Fragment>
              : <path key={item.key} d={roundedBarPath(barX, barY, Math.max(2, barWidth - 2), barHeight, 4, value < 0)} className={`chart-column ${color}${currentAccent}`} />;
          })}
          <text x={x(index)} y={bottom + 24} textAnchor="middle" className="chart-month">{dashboardMonthLabel(row.month, narrow ? "compact" : true)}{row.month === currentMonth ? "*" : ""}</text>
        </g>)}
      </g>
    </svg>
    <div className="chart-point-detail" role="status" aria-live="polite"><div key={selected ? `${animKey}:${selected.month}` : `summary:${rows.at(-1)?.month || ""}`} data-dir={selected && detailDir ? detailDir : undefined} className="chart-point-detail-inner">{selected ? <><strong>{dashboardMonthLabel(selected.month)}{selected.month === currentMonth ? " · Bulan berjalan" : ""}</strong><dl>{series.map((item, idx) => <div key={item.key} style={{ "--i": idx }}><dt>{item.label}</dt><dd>{format(selected[item.key])}</dd></div>)}{extra && <div style={{ "--i": series.length }}><dt>{extra.label}</dt><dd>{extra.format(selected[extra.key])}</dd></div>}</dl></> : rows.length ? <span>Enam bulan hingga {dashboardMonthLabel(rows.at(-1)?.month)}{rows.some((row) => row.month === currentMonth) ? ". * Bulan berjalan." : "."}</span> : null}</div></div>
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
    {visible.length ? <ol key={resetKey} className="dashboard-ranking">{visible.map((row, index) => <li key={row.id || row.label} data-rank={index < 3 ? index + 1 : undefined} style={{ "--i": index % 10 }}>
      <span className="ranking-position">{index + 1}</span>
      <div className="ranking-content"><div className="ranking-caption">{onSelect ? <button type="button" className="text-link" onClick={() => onSelect(row.id)}>{row.label}</button> : <span>{row.label}</span>}<strong className={row.value < 0 ? "negative-value" : ""}>{format(row.value)}</strong></div>
        <div className="ranking-track" aria-hidden="true"><i className="ranking-zero" style={{ left: `${zero}%` }} /><b className={row.value < 0 ? "negative" : ""} style={{ left: `${row.value < 0 ? zero - Math.abs(row.value) / range * 100 : zero}%`, width: `${Math.abs(row.value) / range * 100}%` }} /></div>
      </div>
    </li>)}</ol> : <p key={`empty:${resetKey || ""}`} className="empty-state text-swap">Tidak ada transaksi yang sesuai pada bulan ini.</p>}
    {rows.length > 10 && <button type="button" className="secondary ranking-more" aria-expanded={isExpanded} onClick={() => setExpanded(!isExpanded)}><span key={isExpanded ? "less" : `more:${rows.length}`} className="text-swap">{isExpanded ? "Tampilkan 10" : `Tampilkan ${rows.length}`}</span></button>}
  </>;
}

export function DashboardChartsGrid({ charts = [], month, currentMonth, periodKey, Table, average = null, initialId = "" }) {
  const trendItems = [
    ...charts.filter((chart) => chart.series),
    ...(average ? [{ ...average, id: average.id || "average", isAverage: true }] : []),
  ];
  const monthItems = charts.filter((chart) => !chart.series);
  const allItems = [...trendItems, ...monthItems];
  const resolveId = (id) => {
    const mapped = id === "monthlyProfit" ? "profit" : id === "topNetMargin" ? "product-profit" : id;
    return mapped && allItems.some((item) => item.id === mapped) ? mapped : (allItems[0]?.id || "");
  };
  const initialSelected = resolveId(initialId);
  const initialGroup = monthItems.some((item) => item.id === initialSelected) ? "month" : "trend";
  const [selectedId, setSelectedId] = useState(initialSelected);
  const [navPill, setNavPill] = useState(null);
  const lastByGroupRef = useRef({
    trend: initialGroup === "trend" ? initialSelected : (trendItems[0]?.id || ""),
    month: initialGroup === "month" ? initialSelected : (monthItems[0]?.id || ""),
  });
  const tabRefs = useRef({});
  const tablistRef = useRef(null);
  const prevPillMetaRef = useRef({ id: "", containerWidth: 0 });
  const pendingFocusRef = useRef("");
  const activeIndex = Math.max(0, allItems.findIndex((item) => item.id === selectedId));
  const activeItem = allItems[activeIndex] || allItems[0] || null;
  const activeGroup = activeItem && monthItems.some((item) => item.id === activeItem.id) ? "month" : "trend";
  const prevIndexRef = useRef(activeIndex);
  const stageDirRef = useRef("");
  if (prevIndexRef.current !== activeIndex) {
    stageDirRef.current = activeIndex > prevIndexRef.current ? "forward" : "backward";
    prevIndexRef.current = activeIndex;
  }
  const stageDir = stageDirRef.current;

  useEffect(() => {
    if (!pendingFocusRef.current) return;
    const target = tabRefs.current[pendingFocusRef.current];
    pendingFocusRef.current = "";
    target?.focus?.();
  }, [selectedId]);

  useEffect(() => {
    const container = tablistRef.current;
    const activeEl = activeItem ? tabRefs.current[activeItem.id] : null;
    if (!container || !activeEl) {
      setNavPill(null);
      return;
    }
    let alive = true;
    const initialPrev = prevPillMetaRef.current;
    const prevEl = initialPrev.id ? tabRefs.current[initialPrev.id] : null;
    const effectSwitchedHiddenGroup = Boolean(initialPrev.id && initialPrev.id !== activeItem.id && (!prevEl || !(prevEl.offsetWidth || 0)));
    const effectIsFirst = !initialPrev.id;
    let keepSnapped = effectIsFirst || effectSwitchedHiddenGroup;
    let raf = 0;
    let raf2 = 0;
    const scheduleReleaseSnap = () => {
      if (typeof requestAnimationFrame !== "function") return;
      if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
      if (raf2 && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf2);
      raf = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          if (!alive) return;
          keepSnapped = false;
          setNavPill((prev) => (prev && prev.snap ? { ...prev, snap: false } : prev));
        });
      });
    };
    const measure = () => {
      if (!alive) return;
      const width = activeEl.offsetWidth || 0;
      const height = activeEl.offsetHeight || 0;
      if (!width || !height) {
        setNavPill(null);
        return;
      }
      let x = 0;
      let y = 0;
      let node = activeEl;
      while (node && node !== container) {
        x += node.offsetLeft || 0;
        y += node.offsetTop || 0;
        node = node.offsetParent;
      }
      if (node !== container && typeof container.getBoundingClientRect === "function" && typeof activeEl.getBoundingClientRect === "function") {
        const box = container.getBoundingClientRect();
        const rect = activeEl.getBoundingClientRect();
        x = rect.left - box.left;
        y = rect.top - box.top;
      }
      const prevMeta = prevPillMetaRef.current;
      const containerWidth = container.offsetWidth || 0;
      const resizedContainer = Boolean(prevMeta.containerWidth && containerWidth && Math.abs(prevMeta.containerWidth - containerWidth) > 2);
      if (resizedContainer) {
        keepSnapped = true;
        scheduleReleaseSnap();
      }
      prevPillMetaRef.current = { id: activeItem.id, containerWidth };
      const next = {
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        width: Math.round(width * 10) / 10,
        height: Math.round(height * 10) / 10,
        snap: keepSnapped,
      };
      setNavPill((prev) => (prev && prev.x === next.x && prev.y === next.y && prev.width === next.width && prev.height === next.height && prev.snap === next.snap ? prev : next));
    };
    measure();
    if (keepSnapped) scheduleReleaseSnap();
    const initRaf = typeof requestAnimationFrame === "function" ? requestAnimationFrame(measure) : 0;
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(container);
    observer?.observe(activeEl);
    if (typeof document !== "undefined" && document.fonts?.ready?.then) {
      document.fonts.ready.then(measure).catch?.(() => {});
    }
    if (typeof window !== "undefined") window.addEventListener("resize", measure);
    return () => {
      alive = false;
      if (initRaf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(initRaf);
      if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
      if (raf2 && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf2);
      observer?.disconnect();
      if (typeof window !== "undefined") window.removeEventListener("resize", measure);
    };
  }, [activeItem?.id, activeGroup, month]);

  if (!activeItem) return null;

  const selectItem = (id, moveFocus = false) => {
    const targetGroup = monthItems.some((item) => item.id === id) ? "month" : "trend";
    lastByGroupRef.current[targetGroup] = id;
    if (id === activeItem.id) {
      pendingFocusRef.current = "";
      if (moveFocus) tabRefs.current[id]?.focus?.();
      if (id !== selectedId) setSelectedId(id);
      return;
    }
    pendingFocusRef.current = moveFocus ? id : "";
    setSelectedId(id);
  };

  const selectGroup = (group) => {
    const pool = group === "month" ? monthItems : trendItems;
    if (!pool.length) return;
    const remembered = lastByGroupRef.current[group];
    const nextId = pool.some((item) => item.id === remembered) ? remembered : pool[0].id;
    selectItem(nextId);
  };

  const handleTabKeyDown = (event, itemId) => {
    const index = allItems.findIndex((item) => item.id === itemId);
    if (index < 0) return;
    let nextIndex = -1;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") nextIndex = (index + 1) % allItems.length;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") nextIndex = (index - 1 + allItems.length) % allItems.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = allItems.length - 1;
    if (nextIndex >= 0) {
      event.preventDefault();
      selectItem(allItems[nextIndex].id, true);
    }
  };

  const shortMonthLabel = dashboardMonthLabel(month, true);
  const groups = [
    ...(trendItems.length ? [{ id: "trend", label: "Tren 6 bulan", shortLabel: "Tren 6 bulan", items: trendItems }] : []),
    ...(monthItems.length ? [{ id: "month", label: `Peringkat · ${shortMonthLabel}`, shortLabel: `Peringkat · ${shortMonthLabel}`, items: monthItems }] : []),
  ];

  const periodNode = activeItem.isAverage
    ? (activeItem.periodLabel ? <span key={activeItem.periodKey || activeItem.periodLabel} className="chart-period text-swap">{activeItem.periodLabel}</span> : null)
    : <span key={activeItem.series ? "6m" : month} className={activeItem.series ? "chart-period" : "chart-period text-swap"}>{activeItem.series ? "6 bulan" : shortMonthLabel}</span>;

  return <section className="panel dashboard-analytics" aria-label="Grafik kinerja usaha">
    <div className="analytics-nav">
      {groups.length > 1 && <div className="analytics-group-switch" data-active-group={activeGroup} role="group" aria-label="Kategori grafik">
        {groups.map((group) => <button key={group.id} type="button" className={activeGroup === group.id ? "active" : "secondary"} aria-pressed={activeGroup === group.id} onClick={() => selectGroup(group.id)}>
          <span key={group.id === "month" ? month : "trend"} className={group.id === "month" ? "text-swap" : undefined}>{group.shortLabel}</span>
        </button>)}
      </div>}
      <div ref={tablistRef} className="analytics-tablist" data-indicator={navPill ? "ready" : undefined} role="tablist" aria-label="Pilih analisis kinerja">
        {navPill && <span role="none" className="analytics-sliding-pill" data-snap={navPill.snap ? "true" : undefined} aria-hidden="true" style={{ transform: `translate3d(${navPill.x}px, ${navPill.y}px, 0)`, width: `${navPill.width}px`, height: `${navPill.height}px` }} />}
        {groups.map((group) => <div key={group.id} role="none" className="analytics-nav-group" data-active-group={activeGroup === group.id ? "true" : "false"}>
          <span className="analytics-nav-label" aria-hidden="true">{group.label}</span>
          <div role="none" className="analytics-nav-items">
            {group.items.map((item) => {
              const isActive = item.id === activeItem.id;
              return <button
                key={item.id}
                ref={(node) => { if (node) tabRefs.current[item.id] = node; else delete tabRefs.current[item.id]; }}
                type="button"
                role="tab"
                id={`dashboard-${item.id}-tab`}
                aria-selected={isActive}
                aria-controls={isActive ? `dashboard-${item.id}-panel` : undefined}
                tabIndex={isActive ? 0 : -1}
                className={`analytics-nav-item${isActive ? " active" : ""}`}
                onClick={() => selectItem(item.id)}
                onKeyDown={(event) => handleTabKeyDown(event, item.id)}
              >
                <span className="analytics-nav-title">{item.shortTitle || item.title}</span>
                {item.badge && <span className="analytics-nav-badge">{item.badge}</span>}
              </button>;
            })}
          </div>
        </div>)}
      </div>
    </div>
    <div
      className="analytics-stage"
      role="tabpanel"
      id={`dashboard-${activeItem.id}-panel`}
      aria-labelledby={`dashboard-${activeItem.id}-tab`}
      data-chart={activeItem.id}
    >
      <div key={activeItem.id} data-dir={stageDir || undefined} className="analytics-stage-inner subtab-stage">
        <div className="analytics-stage-head">
          <h3 id={`dashboard-${activeItem.id}-title`}>{activeItem.title}</h3>
          {periodNode}
        </div>
        {activeItem.isAverage ? activeItem.content : <>
          {activeItem.description && <p key={activeItem.description} className="muted chart-description text-swap">{activeItem.description}</p>}
          {activeItem.rows == null ? <p key="unallocated" className="empty-state text-swap">Belum dialokasikan ke apotek.</p> : activeItem.series
            ? <DashboardTrend title={activeItem.title} rows={activeItem.rows} series={activeItem.series} format={activeItem.format} unit={activeItem.unit} line={activeItem.line} extra={activeItem.extra} currentMonth={currentMonth} resetKey={periodKey} />
            : <DashboardRanking rows={activeItem.rows} format={activeItem.format} onSelect={activeItem.onSelect} resetKey={periodKey} />}
          {activeItem.rows && activeItem.rows.length > 0 && <details className="chart-records"><summary>{activeItem.details || "Rincian angka"}</summary><Table paginate={false} headers={activeItem.headers} rows={activeItem.rows} render={activeItem.render || ((row) => [activeItem.onSelect ? <button type="button" className="text-link" onClick={() => activeItem.onSelect(row.id)}>{row.label}</button> : row.label, activeItem.format(row.value)])} /></details>}
        </>}
      </div>
    </div>
  </section>;
}
