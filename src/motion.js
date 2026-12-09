// Pure motion utilities for numeric roll interpolation, directional transitions, stagger budgets, and reduced-motion detection.

const NUMERIC_PATTERN = /^([+-]?)(Rp[\s\u00a0]+)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?((?:[\s\u00a0]+(?:unit|apotek|produk|hr|hari|bln|bulan|catatan|posisi stok|posisi|pengiriman))|%)?$/i;

export function parseAnimatedNumeric(input) {
  if (typeof input === "number" && Number.isFinite(input)) {
    return {
      value: input,
      isCurrency: false,
      currencySeparator: "",
      suffix: "",
      decimals: Number.isInteger(input) ? 0 : Math.min(2, String(input).split(".")[1]?.length || 0),
    };
  }
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(NUMERIC_PATTERN);
  if (!match) return null;
  const [, sign, currencyToken, intPart, fracPart, suffix = ""] = match;
  const rawInt = intPart.replace(/\./g, "");
  const numeric = Number(`${sign === "-" ? "-" : ""}${rawInt}${fracPart ? `.${fracPart}` : ""}`);
  if (!Number.isFinite(numeric) || Math.abs(numeric) > 1e14) return null;
  return {
    value: numeric,
    isCurrency: Boolean(currencyToken),
    currencySeparator: currencyToken ? currencyToken.slice(2) : "",
    suffix,
    decimals: fracPart ? fracPart.length : 0,
    ...(sign === "+" ? { showPlus: true } : {}),
  };
}

export function formatAnimatedNumeric(parsed, currentValue) {
  if (!parsed || !Number.isFinite(currentValue)) return "";
  const factor = 10 ** (parsed.decimals || 0);
  const rounded = Math.round(currentValue * factor) / factor;
  const negative = rounded < 0;
  const abs = Math.abs(rounded);
  const [intRaw, fracRaw = ""] = parsed.decimals > 0 ? abs.toFixed(parsed.decimals).split(".") : [String(Math.round(abs)), ""];
  const groupedInt = intRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const formattedDigits = parsed.decimals > 0 ? `${groupedInt},${fracRaw}` : groupedInt;
  const sign = negative ? "-" : parsed.showPlus && rounded > 0 ? "+" : "";
  if (parsed.isCurrency) {
    return `${sign}Rp${parsed.currencySeparator || "\u00a0"}${formattedDigits}${parsed.suffix}`;
  }
  return `${sign}${formattedDigits}${parsed.suffix}`;
}

export function easeOutCubic(t) {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - (1 - clamped) ** 3;
}

export function computeMonthDirection(previousMonth, nextMonth) {
  const prev = String(previousMonth || "");
  const next = String(nextMonth || "");
  if (prev === next) return "";
  if (!next) return "reset";
  if (!prev) return "next";
  return next > prev ? "next" : "prev";
}

export function computeStepDirection(previousIndex, nextIndex) {
  if (!Number.isFinite(previousIndex) || !Number.isFinite(nextIndex) || previousIndex < 0 || nextIndex < 0) return "";
  if (previousIndex === nextIndex) return "";
  return nextIndex > previousIndex ? "forward" : "backward";
}

export function computeStaggerIndex(index, maxItems = 8) {
  const safeIndex = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  const safeMax = Number.isFinite(maxItems) && maxItems > 0 ? Math.floor(maxItems) : 1;
  return Math.min(safeIndex, safeMax - 1);
}

export function prefersReducedMotion() {
  try {
    return Boolean(typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  } catch {
    return false;
  }
}
