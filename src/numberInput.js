export function stripNonDigits(value) {
  return String(value ?? "").replace(/\D/g, "");
}

function normalizeWholeDigits(rawDigits) {
  const digits = stripNonDigits(rawDigits);
  if (!digits) return "";
  return digits.replace(/^0+(?=\d)/, "");
}

export function formatDigits(value) {
  const digits = normalizeWholeDigits(value);
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function caretForDigitCount(formatted, digitCount) {
  if (!formatted || digitCount <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (formatted[i] >= "0" && formatted[i] <= "9") {
      seen++;
      if (seen >= digitCount) return i + 1;
    }
  }
  return formatted.length;
}

export function editFormattedNumber(nextRaw, selectionEnd, prevDigits = "", inputType = "") {
  const prev = normalizeWholeDigits(prevDigits);
  const prevFormatted = formatDigits(prev);
  const raw = String(nextRaw ?? "");
  const pos = Number.isInteger(selectionEnd) ? Math.max(0, Math.min(selectionEnd, raw.length)) : raw.length;
  let digitsBefore = stripNonDigits(raw.slice(0, pos)).length;
  let rawDigits = stripNonDigits(raw);

  // If the user deleted a single thousand separator ".", remove the adjacent digit in the deletion direction.
  const isDelete = !inputType || inputType.startsWith("delete");
  if (isDelete && rawDigits === prev && raw.length === prevFormatted.length - 1) {
    if (inputType === "deleteContentForward" && digitsBefore < rawDigits.length) {
      rawDigits = rawDigits.slice(0, digitsBefore) + rawDigits.slice(digitsBefore + 1);
    } else if (digitsBefore > 0) {
      rawDigits = rawDigits.slice(0, digitsBefore - 1) + rawDigits.slice(digitsBefore);
      digitsBefore -= 1;
    }
  }

  const normalized = normalizeWholeDigits(rawDigits);
  const strippedLeading = rawDigits.length - normalized.length;
  const adjustedBefore = Math.max(0, digitsBefore - Math.min(strippedLeading, digitsBefore));
  const formatted = formatDigits(normalized);
  return {
    digits: normalized,
    formatted,
    caret: caretForDigitCount(formatted, adjustedBefore),
  };
}
