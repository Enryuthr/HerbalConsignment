import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Building2, Box, ReceiptText, Search, X, ArrowUpRight, House } from "lucide-react";
import { globalSearch, pharmacyHealthScores } from "./analytics.js";
import { balanceReportRows, stockReportRows, today } from "./reports.js";
import { formatDisplayDate } from "./locale.js";

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const numbers = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

export function QuickSearchTrigger({ onOpen }) {
  return <button
    type="button"
    className="secondary quick-search-trigger"
    onClick={onOpen}
    aria-label="Pencarian cepat (Ctrl+K)"
    title="Pencarian cepat (Ctrl+K)"
  >
    <Search aria-hidden="true" />
    <span className="quick-search-trigger-label">Cari…</span>
    <kbd className="quick-search-kbd" aria-hidden="true">Ctrl K</kbd>
  </button>;
}

export default function QuickSearch({
  open,
  onOpen,
  onClose,
  data,
  isOwner = false,
  recentPharmacyIds = [],
  onSelectPharmacy,
  onSelectPharmacyStart,
  onSelectProduct,
  onSelectTransaction,
}) {
  const [query, setQuery] = useState("");
  const deferredQuery = React.useDeferredValue ? React.useDeferredValue(query) : query;
  const [activeIndex, setActiveIndex] = useState(0);
  const dialogRef = useRef(null);
  const bodyRef = useRef(null);
  const inputRef = useRef(null);
  const triggerRef = useRef(null);
  const callbacksRef = useRef({ onOpen, onClose });
  callbacksRef.current = { onOpen, onClose };

  useEffect(() => {
    function onKeyDown(event) {
      const busyForm = document.querySelector?.('.dialog-panel form[aria-busy="true"]');
      if (busyForm) return;
      if ((event.ctrlKey || event.metaKey) && String(event.key || "").toLowerCase() === "k") {
        if (!open && document.querySelector?.("dialog[open]")) return;
        event.preventDefault();
        if (open) callbacksRef.current.onClose?.();
        else callbacksRef.current.onOpen?.();
        return;
      }
      if (!open && event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const tag = String(event.target?.tagName || "").toLowerCase();
        const editable = event.target?.isContentEditable || tag === "input" || tag === "textarea" || tag === "select";
        if (!editable && !document.querySelector?.("dialog[open]")) {
          event.preventDefault();
          callbacksRef.current.onOpen?.();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const onPop = () => callbacksRef.current.onClose?.();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      triggerRef.current = document.activeElement;
      setQuery("");
      setActiveIndex(0);
      dialog.showModal();
      window.dispatchEvent(new Event("herbal-dialog-open"));
      document.body.classList.add("dialog-open");
      requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    } else if (!open && dialog.open) {
      dialog.close();
      if (!document.querySelector?.("dialog[open]")) {
        document.body.classList.remove("dialog-open");
        if (triggerRef.current?.isConnected) triggerRef.current.focus({ preventScroll: true });
      }
    }
    return () => {
      if (!document.querySelector?.("dialog[open]")) document.body.classList.remove("dialog-open");
    };
  }, [open]);

  const emptyResults = { query: "", pharmacies: [], products: [], transactions: [], total: 0 };
  const lastResultsRef = useRef(emptyResults);
  const lastRecentRef = useRef([]);

  const currentDate = today();
  const results = useMemo(() => {
    if (!open) return emptyResults;
    return globalSearch(data, deferredQuery, { isOwner, asOf: currentDate, limitPerGroup: 6 });
  }, [open, data, deferredQuery, isOwner, currentDate]);

  const recentPharmacies = useMemo(() => {
    if (!open || results.query) return [];
    const balanceMap = new Map(balanceReportRows(data, { endDate: currentDate }, false).map((row) => [row.pharmacy_id, row.balance || 0]));
    const stockMap = new Map();
    for (const row of stockReportRows(data, { endDate: currentDate }, false)) {
      if (row.remaining > 0) stockMap.set(row.pharmacy_id, (stockMap.get(row.pharmacy_id) || 0) + row.remaining);
    }
    const healthMap = pharmacyHealthScores(data, { asOf: currentDate });
    const ids = recentPharmacyIds.length
      ? recentPharmacyIds
      : data.pharmacies.slice(0, 4).map((row) => row.id);
    return ids
      .map((id) => data.pharmacies.find((row) => row.id === id))
      .filter(Boolean)
      .slice(0, 4)
      .map((row) => ({
        id: row.id,
        code: row.code || "",
        name: row.name,
        balance: balanceMap.get(row.id) || 0,
        stock: stockMap.get(row.id) || 0,
        health: healthMap.get(row.id) || null,
      }));
  }, [open, results.query, data, recentPharmacyIds, currentDate]);

  if (open) {
    lastResultsRef.current = results;
    lastRecentRef.current = recentPharmacies;
  }
  const displayResults = open ? results : lastResultsRef.current;
  const displayRecent = open ? recentPharmacies : lastRecentRef.current;

  const flatItems = useMemo(() => {
    if (!results.query) {
      return recentPharmacies.map((row) => ({ type: "pharmacy", item: row }));
    }
    return [
      ...results.pharmacies.map((item) => ({ type: "pharmacy", item })),
      ...results.products.map((item) => ({ type: "product", item })),
      ...results.transactions.map((item) => ({ type: "transaction", item })),
    ];
  }, [results, recentPharmacies]);

  useEffect(() => {
    setActiveIndex(0);
  }, [deferredQuery, open]);

  const effectiveActiveIndex = flatItems.length ? Math.min(activeIndex, flatItems.length - 1) : 0;

  useEffect(() => {
    if (!open) return;
    const activeNode = bodyRef.current?.querySelector?.('[data-active="true"]');
    activeNode?.scrollIntoView?.({ block: "nearest" });
  }, [open, effectiveActiveIndex, deferredQuery]);

  function closeDialogBeforeAction() {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    if (!document.querySelector?.("dialog[open]")) {
      document.body.classList.remove("dialog-open");
      if (triggerRef.current?.isConnected) triggerRef.current.focus({ preventScroll: true });
    }
    onClose?.();
  }

  function activateEntry(entry) {
    if (!entry) return;
    closeDialogBeforeAction();
    if (entry.type === "pharmacy") {
      onSelectPharmacy?.(entry.item.id);
    } else if (entry.type === "product") {
      onSelectProduct?.(entry.item);
    } else if (entry.type === "transaction") {
      onSelectTransaction?.(entry.item);
    }
  }

  function handleKeyDown(event) {
    if (event.key === "ArrowDown" && flatItems.length) {
      event.preventDefault();
      setActiveIndex((index) => (Math.min(index, flatItems.length - 1) + 1) % flatItems.length);
    } else if (event.key === "ArrowUp" && flatItems.length) {
      event.preventDefault();
      setActiveIndex((index) => (Math.min(index, flatItems.length - 1) - 1 + flatItems.length) % flatItems.length);
    } else if (event.key === "Enter" && event.target === inputRef.current) {
      let target = flatItems[effectiveActiveIndex];
      if (query.trim() !== deferredQuery.trim()) {
        const live = globalSearch(data, query, { isOwner, asOf: currentDate, limitPerGroup: 6 });
        const liveItems = !live.query
          ? recentPharmacies.map((row) => ({ type: "pharmacy", item: row }))
          : [
              ...live.pharmacies.map((item) => ({ type: "pharmacy", item })),
              ...live.products.map((item) => ({ type: "product", item })),
              ...live.transactions.map((item) => ({ type: "transaction", item })),
            ];
        target = liveItems[0];
      }
      if (target) {
        event.preventDefault();
        activateEntry(target);
      }
    }
  }

  const pharmacyOffset = 0;
  const productOffset = displayResults.pharmacies.length;
  const txOffset = productOffset + displayResults.products.length;

  function renderPharmacyRow(row, flatIdx) {
    const selected = flatIdx === effectiveActiveIndex;
    return <li key={row.id} style={{ "--i": Math.min(flatIdx, 6) }} data-active={selected ? "true" : undefined} className={`quick-search-item has-side-action${selected ? " active" : ""}`}>
      <button
        type="button"
        className="quick-search-main"
        onMouseEnter={() => setActiveIndex(flatIdx)}
        onClick={() => activateEntry({ type: "pharmacy", item: row })}
      >
        <span className="quick-search-title">
          <strong>{row.name}</strong>
          {row.code && <small className="quick-search-code">{row.code}</small>}
          {row.health && <span className={`health-pill tier-${row.health.tier}`}>{row.health.label}</span>}
        </span>
        <span className="quick-search-meta">
          <span>Stok {numbers.format(row.stock)} unit</span>
          <span>·</span>
          <span className={row.balance > 0 ? "text-amber" : undefined}>
            {row.balance < 0 ? `Kredit ${money.format(Math.abs(row.balance))}` : `Tagihan ${money.format(row.balance)}`}
          </span>
        </span>
      </button>
      {onSelectPharmacyStart && <button
        type="button"
        className="secondary quick-search-side-btn"
        title={`Pilih ${row.name} di Mulai`}
        aria-label={`Pilih ${row.name} di Mulai`}
        onClick={() => {
          closeDialogBeforeAction();
          onSelectPharmacyStart(row.id);
        }}
      >
        <House aria-hidden="true" />
        <span>Mulai</span>
      </button>}
    </li>;
  }

  return createPortal(
    <dialog
      ref={dialogRef}
      className="dialog-panel quick-search-dialog"
      aria-label="Pencarian cepat global"
      onCancel={(event) => { event.preventDefault(); onClose?.(); }}
      onKeyDown={handleKeyDown}
      onClick={(event) => { if (event.target === dialogRef.current) onClose?.(); }}
    >
      <div className="quick-search-head">
        <Search className="quick-search-icon" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          className="quick-search-input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari apotek, produk, atau kode nota (DB001, S006, PAY005)…"
          aria-label="Cari apotek, produk, atau kode nota"
          autoComplete="off"
          spellCheck={false}
        />
        {query && <button type="button" className="secondary icon-button quick-search-clear" aria-label="Bersihkan pencarian" onClick={() => { setQuery(""); inputRef.current?.focus(); }}><X aria-hidden="true" /></button>}
        <button type="button" className="secondary icon-button dialog-close-btn" aria-label="Tutup pencarian" onClick={onClose}><X aria-hidden="true" /></button>
      </div>

      <div ref={bodyRef} className="quick-search-body">
        <div key={!displayResults.query ? "recent" : displayResults.total === 0 ? "empty" : "results"} className="quick-search-results-stage">
        {!displayResults.query ? <>
          {displayRecent.length > 0 && <section className="quick-search-group" aria-label="Apotek cepat">
            <h4><Building2 aria-hidden="true" /><span>{recentPharmacyIds.length ? "Apotek terakhir" : "Apotek terdaftar"}</span></h4>
            <ul className="quick-search-list">{displayRecent.map((row, idx) => renderPharmacyRow(row, idx))}</ul>
          </section>}
          <p className="muted quick-search-hint">Ketik nama apotek, produk{isOwner ? ", pemasok" : ""}, atau kode transaksi (DB, S, PAY, R{isOwner ? ", E, SPAY" : ""}). Gunakan panah ↑↓ dan Enter.</p>
        </> : displayResults.total === 0 ? (
          <p className="empty-state quick-search-empty">Tidak ada hasil untuk “{displayResults.query}”.</p>
        ) : <>
          {displayResults.pharmacies.length > 0 && <section className="quick-search-group" aria-label="Hasil apotek">
            <h4><Building2 aria-hidden="true" /><span>Apotek</span></h4>
            <ul className="quick-search-list">{displayResults.pharmacies.map((row, idx) => renderPharmacyRow(row, pharmacyOffset + idx))}</ul>
          </section>}
          {displayResults.products.length > 0 && <section className="quick-search-group" aria-label="Hasil produk">
            <h4><Box aria-hidden="true" /><span>Produk</span></h4>
            <ul className="quick-search-list">
              {displayResults.products.map((row, idx) => {
                const flatIdx = productOffset + idx;
                const selected = flatIdx === effectiveActiveIndex;
                return <li key={row.id} style={{ "--i": Math.min(flatIdx, 6) }} data-active={selected ? "true" : undefined} className={`quick-search-item${selected ? " active" : ""}`}>
                  <button
                    type="button"
                    className="quick-search-main"
                    onMouseEnter={() => setActiveIndex(flatIdx)}
                    onClick={() => activateEntry({ type: "product", item: row })}
                  >
                    <span className="quick-search-title">
                      <strong>{row.name}</strong>
                      {row.code && <small className="quick-search-code">{row.code}</small>}
                    </span>
                    <span className="quick-search-meta">
                      <span>Sisa {numbers.format(row.totalRemaining)} unit di {numbers.format(row.pharmacyCount)} apotek</span>
                      <span>·</span>
                      <span>Jual {money.format(row.selling_price)}</span>
                      {row.supplier_name && <><span>·</span><span>{row.supplier_name}</span></>}
                    </span>
                  </button>
                  <span className="quick-search-go" aria-hidden="true"><ArrowUpRight /></span>
                </li>;
              })}
            </ul>
          </section>}
          {displayResults.transactions.length > 0 && <section className="quick-search-group" aria-label="Hasil transaksi">
            <h4><ReceiptText aria-hidden="true" /><span>Transaksi &amp; Nota</span></h4>
            <ul className="quick-search-list">
              {displayResults.transactions.map((row, idx) => {
                const flatIdx = txOffset + idx;
                const selected = flatIdx === effectiveActiveIndex;
                return <li key={row.id} style={{ "--i": Math.min(flatIdx, 6) }} data-active={selected ? "true" : undefined} className={`quick-search-item${selected ? " active" : ""}`}>
                  <button
                    type="button"
                    className="quick-search-main"
                    onMouseEnter={() => setActiveIndex(flatIdx)}
                    onClick={() => activateEntry({ type: "transaction", item: row })}
                  >
                    <span className="quick-search-title">
                      <span className="quick-search-kind">{row.kindLabel}</span>
                      <strong>{row.title}</strong>
                    </span>
                    <span className="quick-search-meta">
                      {row.date && <span>{formatDisplayDate(row.date)}</span>}
                      {row.date && <span>·</span>}
                      <span>{row.meta}</span>
                    </span>
                  </button>
                  <span className="quick-search-go" aria-hidden="true"><ArrowUpRight /></span>
                </li>;
              })}
            </ul>
          </section>}
        </>}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
