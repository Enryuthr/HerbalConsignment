export function isConnectionFailure(error) {
  if (error?.code) return false;
  return [0, 408, 502, 503, 504].includes(error?.status)
    || error?.name === "AbortError"
    || /fetch|load failed|abort|network|offline|connection|timeout|timed out/i.test(error?.message || "");
}

export function createOutbox({ storage, send, isOnline = () => true, isActive = () => true, onChange = () => {} }) {
  const running = new Map(), sending = new Map(), confirmed = new Map();
  const key = (scope) => `herbal_pending:v1:${scope}`;
  function entries(scope) {
    if (!scope) return [];
    let value;
    try { value = JSON.parse(storage().getItem(key(scope)) || "[]"); }
    catch { throw new Error("Antrean di HP tidak dapat dibaca. Jangan hapus data browser; hubungi pemilik."); }
    if (!Array.isArray(value) || value.some((row) => !row?.id || !row.name || row.id !== row.args?.p_request_id || row.args?.p_document?.business_id !== scope.split(":")[1] || !["pending", "failed"].includes(row.status))) throw new Error("Antrean di HP tidak valid. Jangan hapus data browser; hubungi pemilik.");
    return value;
  }
  function write(scope, rows) {
    try { storage().setItem(key(scope), JSON.stringify(rows)); }
    catch { throw new Error("Penyimpanan HP penuh atau diblokir. Catatan belum masuk antrean; isian tetap ada di formulir."); }
    onChange(scope);
  }
  const sameTransaction = (a, b) => a.name === b.name && JSON.stringify(a.args) === JSON.stringify(b.args);
  function updateEntry(scope, previous, next) {
    const rows = entries(scope);
    const index = rows.findIndex((row) => row.id === previous.id && row.status === previous.status && sameTransaction(row, previous));
    if (index < 0) return false;
    rows.splice(index, 1, ...(next ? [next] : []));
    write(scope, rows);
    return true;
  }
  async function transmit(scope, entry) {
    const id = `${scope}:${entry.id}`;
    if (sending.has(id)) return sending.get(id);
    const request = (async () => {
      const result = await send(entry.name, entry.args);
      confirmed.set(scope, { entry, result, savedAt: new Date().toISOString() });
      try { updateEntry(scope, entry); } catch (error) { error.confirmedResult = result; throw error; }
      return result;
    })();
    sending.set(id, request);
    try { return await request; } finally { sending.delete(id); }
  }
  async function submit(scope, name, args, allowQueue = true, repair = false) {
    if (!allowQueue) return send(name, args);
    if (!scope || scope.split(":")[1] !== args.p_document?.business_id) throw new Error("Usaha aktif belum siap. Muat ulang sebelum menyimpan; isian tetap tersimpan.");
    const existing = entries(scope);
    const id = args.p_request_id;
    if (!id) throw new Error("Nomor permintaan belum tersedia. Buka kembali draf sebelum menyimpan.");
    const prior = existing.find((row) => row.id === id);
    const changedQueue = "Catatan antrean ini sudah berubah. Tutup formulir lalu periksa antrean.";
    let entry = prior;
    if (repair) {
      if (prior?.status !== "failed" || prior.name !== name || prior.args.p_kind !== args.p_kind || sending.has(`${scope}:${id}`)) throw new Error(changedQueue);
      entry = { ...prior, args, status: "pending", error: "" };
      if (!updateEntry(scope, prior, entry)) throw new Error(changedQueue);
    } else if (prior) {
      if (!sameTransaction(prior, { name, args })) throw new Error("Catatan ini sudah berada dalam antrean. Kirim antrean yang ada terlebih dahulu.");
      if (prior.status === "failed") throw new Error("Buka catatan dari antrean untuk memperbaikinya.");
    } else {
      entry = { id, name, args, status: "pending", created_at: new Date().toISOString(), error: "" };
      write(scope, [...existing, entry]);
    }
    if (!isOnline() || !isActive(scope)) return { queued: true, request_id: id };
    const queue = entries(scope);
    const entryIndex = queue.findIndex((row) => row.id === id);
    const pharmacyId = entry.args?.p_document?.pharmacy_id || "";
    const blockedByEarlier = entryIndex > 0 && queue.slice(0, entryIndex).some((row) => {
      const priorPharmacy = row.args?.p_document?.pharmacy_id || "";
      return !pharmacyId || !priorPharmacy || priorPharmacy === pharmacyId;
    });
    if (blockedByEarlier) return { queued: true, request_id: id };
    try { return await transmit(scope, entry); }
    catch (error) {
      if ("confirmedResult" in error) return { ...error.confirmedResult, confirmationPending: true };
      if (isConnectionFailure(error)) return { queued: true, request_id: id };
      // Keep the queue record available when a repair still needs work.
      updateEntry(scope, entry, repair ? { ...entry, status: "failed", error: error.message || "Perlu diperiksa sebelum dikirim ulang." } : undefined);
      throw error;
    }
  }
  async function flush(scope, { retryFailed = false } = {}) {
    if (running.has(scope)) {
      if (!retryFailed) return running.get(scope);
      const first = await running.get(scope);
      return first + await flush(scope, { retryFailed: true });
    }
    const job = (async () => {
      let saved = 0;
      const seen = new Set();
      const blockedPharmacies = new Set();
      let blockedGlobal = false;
      while (isOnline() && isActive(scope)) {
        const current = entries(scope);
        let entry = current.find((row) => {
          if (seen.has(row.id) || blockedGlobal) return false;
          const pharmacyId = row.args?.p_document?.pharmacy_id || "";
          return !(pharmacyId && blockedPharmacies.has(pharmacyId));
        });
        if (!entry) break;
        seen.add(entry.id);
        const pharmacyId = entry.args?.p_document?.pharmacy_id || "";
        if (entry.status === "failed" && !retryFailed) {
          if (pharmacyId) { blockedPharmacies.add(pharmacyId); continue; }
          blockedGlobal = true;
          break;
        }
        if (entry.status === "failed") {
          const retry = { ...entry, status: "pending", error: "" };
          if (!updateEntry(scope, entry, retry)) continue;
          entry = retry;
        }
        try { await transmit(scope, entry); saved++; }
        catch (error) {
          if ("confirmedResult" in error) { saved++; break; }
          if (isConnectionFailure(error)) break;
          updateEntry(scope, entry, { ...entry, status: "failed", error: error.message || "Perlu diperiksa sebelum dikirim ulang." });
          if (pharmacyId) { blockedPharmacies.add(pharmacyId); continue; }
          break;
        }
      }
      return saved;
    })();
    running.set(scope, job);
    try { return await job; } finally { running.delete(scope); }
  }
  function discard(scope, id) {
    if (!scope || !id || running.has(scope) || sending.has(`${scope}:${id}`)) return false;
    const rows = entries(scope);
    const index = rows.findIndex((row) => row.id === id);
    if (index < 0) return false;
    rows.splice(index, 1);
    write(scope, rows);
    return true;
  }
  return { entries, submit, flush, discard, lastConfirmed: (scope) => confirmed.get(scope) || null };
}

export function queuedDraft(entry) {
  const item = entry.args.p_document;
  const common = { request_id: entry.id, code: "", date: item.date, pharmacy_id: item.pharmacy_id || "", notes: item.notes || "" };
  if (["save_sale", "save_delivery"].includes(entry.name)) {
    const sale = entry.name === "save_sale", quantityKey = sale ? "quantity_sold" : "quantity_sent";
    return { kind: sale ? "sale" : "delivery", tab: sale ? "Sales" : "Deliveries", form: { ...common, items: item.items.map((line) => ({ product_id: line.product_id, [quantityKey]: line.quantity, ...(sale ? {} : { lot_number: line.lot_number || "", expires_on: line.expires_on || "" }) })) } };
  }
  if (entry.name === "save_inventory_return") return { kind: "return", tab: "Returns", form: { ...common, product_id: item.product_id, quantity_returned: item.quantity, reason: item.reason } };
  if (entry.name === "save_money_record" && entry.args.p_kind === "payment") return { kind: "payment", tab: "Payments", form: { ...common, amount_paid: item.amount } };
  if (entry.name === "save_business_check" && entry.args.p_kind === "followup") return { kind: "followup", tab: "Collections", form: { request_id: entry.id, pharmacy_id: item.pharmacy_id || "", next_followup: item.next_followup || "", due_date: item.due_date || "", notes: item.notes || "" } };
  throw new Error("Buka halaman asal untuk memperbaiki catatan ini.");
}
