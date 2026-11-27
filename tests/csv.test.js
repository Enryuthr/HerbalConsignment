import assert from "node:assert/strict";
import { parse } from "csv-parse/sync";
import { serializeCsv } from "../src/csv.js";
import { dateInRange, today } from "../src/reports.js";

const csv = serializeCsv([
  ["Nama", "Catatan", "Jumlah"],
  ["Jamu, Sehat", "Baris satu\nBaris \"dua\"", 12500],
  ["=HYPERLINK(\"https://example.test\")", "+10", ""],
  ["Unicode", "Jahe merah — sehat", 0],
]);
const rows = parse(csv, { bom: true, relax_quotes: false });

assert.deepEqual(rows, [
  ["Nama", "Catatan", "Jumlah"],
  ["Jamu, Sehat", "Baris satu\nBaris \"dua\"", "12500"],
  ["'=HYPERLINK(\"https://example.test\")", "'+10", ""],
  ["Unicode", "Jahe merah — sehat", "0"],
]);
assert.match(csv, /^\ufeff/);
assert.equal(today(new Date("2026-09-14T18:00:00Z")), "2026-09-15", "Jakarta 01:00 must use the new business date");
assert.equal(today(new Date("2026-09-14T16:59:59Z")), "2026-09-14");
assert.equal(dateInRange("2026-09-15", { startDate: "2026-09-16", endDate: "2026-09-15" }), false);

console.log("CSV round-trip and Jakarta date tests passed");
