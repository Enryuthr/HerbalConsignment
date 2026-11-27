import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { encryptArchive, decryptArchive, connectionEnvironment } from "../scripts/backup-db.mjs";

assert.throws(() => connectionEnvironment("https://example.supabase.co"));
assert.throws(() => connectionEnvironment("postgresql://postgres:secret@db.example.com/postgres", true), /loopback/);
assert.equal(connectionEnvironment("postgresql://postgres:local@127.0.0.1:5432/postgres", true).PGSSLMODE, "disable");
assert.equal(connectionEnvironment("postgresql://postgres:secret@db.example.com/postgres").PGSSLMODE, "require");
const dir = await mkdtemp(path.join(tmpdir(), "herbal-backup-unit-"));
const archive = path.join(dir, "sample.hcb"), plain = path.join(dir, "plain"), bad = path.join(dir, "bad"), modified = path.join(dir, "modified.hcb");
try {
  const password = "only-for-tests-012345678901234567890123456789";
  await encryptArchive(Readable.from([Buffer.from("private-data")]), archive, password, { format: "unit-test", count: 2 });
  const encrypted = await readFile(archive);
  assert.equal(encrypted.includes(Buffer.from("private-data")), false);
  const restored = await decryptArchive(archive, plain, password);
  assert.equal(restored.manifest.count, 2);
  assert.equal((await readFile(plain)).subarray(restored.archiveOffset).toString(), "private-data");
  await assert.rejects(() => decryptArchive(archive, plain, password), /EEXIST/);
  assert.equal((await readFile(plain)).subarray(restored.archiveOffset).toString(), "private-data", "An existing destination must never be removed on overwrite failure");
  await assert.rejects(() => decryptArchive(archive, bad, "wrong-012345678901234567890123456789"), /authentication/);
  encrypted[encrypted.length - 20] ^= 1; await writeFile(modified, encrypted);
  await assert.rejects(() => decryptArchive(modified, bad, password), /authentication/);
  await assert.rejects(() => encryptArchive(Readable.from(["data"]), archive, password, {}), /EEXIST/);
} finally { for (const file of [archive, plain, bad, modified]) await rm(file, { force: true }); await rmdir(dir); }
console.log("Encrypted backup round-trip, tamper detection, overwrite protection and local-only restore safeguards passed");
