import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const ownerTabs = JSON.parse(source.match(/const ownerTabs = (\[[^\n]+\]);/)[1]);
const groupSource = source.slice(source.indexOf("const navGroups"), source.indexOf("const tabIcons"));
const groupedTabs = [...groupSource.matchAll(/tabs: (\[[^\n]+\])/g)].flatMap((match) => JSON.parse(match[1]));

assert.deepEqual(groupedTabs, ownerTabs);
assert.deepEqual([...groupSource.matchAll(/label: "([^"]+)"/g)].map((match) => match[1]), ["Ringkasan", "Data utama", "Transaksi", "Finance", "Administrasi"]);
assert.match(source, /group\.tabs\.filter\(\(tab\) => tabs\.includes\(tab\)\)/);
assert.match(source, /title="Semua halaman" open={menuOpen}/);
assert.match(source, /\["Sales", "Deliveries", "Payments", "Inventory"\]\.filter\(\(tab\) => tabs\.includes\(tab\)\)/);
assert.match(styles, /\.sidebar nav \{[\s\S]*?overflow-y: auto;/);

console.log("navigation regression tests passed");
