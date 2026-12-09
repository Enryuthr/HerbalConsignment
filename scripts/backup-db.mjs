import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync, createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, readFileSync, readdirSync } from "node:fs";
import { appendFile, mkdir, mkdtemp, open, rm, rmdir, stat } from "node:fs/promises";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const MAGIC = Buffer.from("HCBK1");
const PG_ENV = ["PGHOST", "PGPORT", "PGUSER", "PGPASSWORD", "PGDATABASE", "PGSSLMODE", "PGTZ", "PGDATESTYLE", "PGCONNECT_TIMEOUT", "PGOPTIONS"];
const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;

export function connectionEnvironment(value, restore = false) {
  let url;
  try { url = new URL(value); } catch { throw new Error("A PostgreSQL connection URL is required; the public app key cannot be used."); }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("Use a PostgreSQL connection URL.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const loopback = ["localhost", "127.0.0.1", "::1"].includes(host);
  if (restore && !loopback) throw new Error("Restore verification only accepts a loopback test database. Production restore is disabled.");
  return { PGHOST: host, PGPORT: url.port || "5432", PGUSER: decodeURIComponent(url.username || "postgres"), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: decodeURIComponent(url.pathname.slice(1) || "postgres"), PGSSLMODE: loopback ? "disable" : "require", PGTZ: "UTC", PGDATESTYLE: "ISO, YMD", PGCONNECT_TIMEOUT: "20", PGOPTIONS: "-c client_min_messages=warning" };
}

function command(tool, args, pg) {
  const env = { ...process.env, ...pg };
  delete env.HERBAL_BACKUP_ENCRYPTION_KEY;
  delete env.HERBAL_BACKUP_DATABASE_URL;
  delete env.HERBAL_RESTORE_DATABASE_URL;
  const container = process.env.HERBAL_BACKUP_DOCKER_CONTAINER;
  const child = container ? spawn("docker", ["exec", "-i", ...PG_ENV.flatMap((key) => ["-e", key]), container, tool, ...args], { env, stdio: ["pipe", "pipe", "pipe"] }) : spawn(tool, args, { env, stdio: ["pipe", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-6000); });
  const done = new Promise((resolve, reject) => {
    child.on("error", () => reject(new Error(`Could not start ${tool}. Install a matching PostgreSQL client or configure the Docker client container.`)));
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(`${tool} failed: ${stderr.replaceAll(pg.PGPASSWORD || "\0", "[redacted]")}`)));
  });
  // A consumer may be reading a pipe before it awaits the process result.
  done.catch(() => {});
  return { child, done };
}

async function sql(text, pg) {
  const { child, done } = command("psql", ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"], pg);
  let stdout = "";
  child.stdout.on("data", (chunk) => { stdout += chunk; });
  child.stdin.end(text);
  await done;
  return stdout.trim();
}

async function snapshotSession(pg) {
  const { child, done } = command("psql", ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"], pg);
  const reader = createInterface({ input: child.stdout });
  const buffered = [], waiting = [];
  const rejectAll = (error) => { for (const next of waiting.splice(0)) next.reject(error); };
  reader.on("line", (line) => { const next = waiting.shift(); if (next) next.resolve(line); else buffered.push(line); });
  reader.on("close", () => rejectAll(new Error("The backup snapshot session ended unexpectedly.")));
  done.catch(rejectAll);
  async function query(text) {
    const result = buffered.length ? Promise.resolve(buffered.shift()) : new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    child.stdin.write(`${text};\n`);
    return result;
  }
  try {
    child.stdin.write("begin isolation level repeatable read read only;\n");
    const id = await query("select pg_export_snapshot()");
    if (!/^[a-f0-9-]+$/i.test(id)) throw new Error("The backup snapshot identifier is invalid.");
    return { id, query, close: async () => { child.stdin.end("rollback;\n"); await done; reader.close(); } };
  } catch (error) {
    reader.close();
    child.kill();
    throw error;
  }
}

function sourceFiles() {
  return ["supabase/tests/bootstrap.sql", "supabase/schema.sql", ...readdirSync(path.join(ROOT, "supabase/migrations")).filter((file) => file.endsWith(".sql")).sort().map((file) => `supabase/migrations/${file}`)].map((file) => ({ file, sha256: createHash("sha256").update(readFileSync(path.join(ROOT, file))).digest("hex") }));
}

const tableDigestQuery = (schema, table) => `select jsonb_build_object('rows',count(*)::text,'checksum',md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' order by md5(to_jsonb(t)::text) collate "C"),''))) from ${quote(schema)}.${quote(table)} t`;

export async function encryptArchive(input, destination, password, manifest) {
  if (password.length < 32) throw new Error("Use a random backup encryption key of at least 32 characters.");
  await mkdir(path.dirname(destination), { recursive: true });
  const salt = randomBytes(16), iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", scryptSync(password, salt, 32), iv);
  const json = Buffer.from(JSON.stringify(manifest));
  const length = Buffer.alloc(4); length.writeUInt32BE(json.length);
  const output = createWriteStream(destination, { flags: "wx", mode: 0o600 });
  let owned = false; output.once("open", () => { owned = true; });
  output.write(Buffer.concat([MAGIC, salt, iv]));
  try {
    await pipeline(Readable.from((async function* () { yield length; yield json; for await (const chunk of input) yield chunk; })()), cipher, output);
    await appendFile(destination, cipher.getAuthTag());
  } catch (error) { if (owned) await rm(destination, { force: true }); throw error; }
}

export async function decryptArchive(source, destination, password) {
  const size = (await stat(source)).size;
  if (size < 53) throw new Error("The encrypted backup is incomplete.");
  const file = await open(source, "r");
  const header = Buffer.alloc(33), tag = Buffer.alloc(16);
  try { await file.read(header, 0, 33, 0); await file.read(tag, 0, 16, size - 16); } finally { await file.close(); }
  if (!header.subarray(0, 5).equals(MAGIC)) throw new Error("Unknown encrypted backup format.");
  const decipher = createDecipheriv("aes-256-gcm", scryptSync(password, header.subarray(5, 21), 32), header.subarray(21));
  decipher.setAuthTag(tag);
  const output = createWriteStream(destination, { flags: "wx", mode: 0o600 });
  let owned = false; output.once("open", () => { owned = true; });
  try { await pipeline(createReadStream(source, { start: 33, end: size - 17 }), decipher, output); }
  catch (error) { if (owned) await rm(destination, { force: true }); if (error.code === "EEXIST") throw error; throw new Error("Backup authentication failed. Check the encryption key and file integrity."); }
  const body = await open(destination, "r");
  try {
    const length = Buffer.alloc(4); await body.read(length, 0, 4, 0);
    const bytes = length.readUInt32BE();
    if (bytes > 1048576) throw new Error("Backup manifest exceeds the allowed size.");
    const json = Buffer.alloc(bytes); await body.read(json, 0, bytes, 4);
    return { manifest: JSON.parse(json.toString("utf8")), archiveOffset: 4 + bytes };
  } finally { await body.close(); }
}

export async function backup(destination, password, pg) {
  const session = await snapshotSession(pg);
  let dump;
  let encrypted = false;
  try {
    const tables = JSON.parse(await session.query("select coalesce(jsonb_agg(jsonb_build_object('schema',table_schema,'table',table_name) order by table_schema,table_name),'[]'::jsonb) from information_schema.tables where table_schema in ('public','private') and table_type='BASE TABLE'"));
    for (const table of tables) Object.assign(table, JSON.parse(await session.query(tableDigestQuery(table.schema, table.table))));
    const users = JSON.parse(await session.query("select coalesce(jsonb_agg(id order by id),'[]'::jsonb) from auth.users"));
    const manifest = { format: "herbal-app-data-v1", created_at: new Date().toISOString(), commit: process.env.GITHUB_SHA || null, source_files: sourceFiles(), tables, users };
    dump = command("pg_dump", ["--data-only", "--format=custom", "--no-owner", "--no-acl", "--schema=public", "--schema=private", `--snapshot=${session.id}`], pg);
    dump.child.stdin.end();
    await encryptArchive(dump.child.stdout, destination, password, manifest);
    encrypted = true;
    await dump.done;
    console.log(`Encrypted application backup created: ${path.basename(destination)} (${tables.length} tables).`);
  } catch (error) { dump?.child.kill(); if (encrypted) await rm(destination, { force: true }); throw error; }
  finally { await session.close(); }
}

export async function verifyRestore(source, password, pg) {
  if (!["localhost", "127.0.0.1", "::1"].includes(pg.PGHOST)) throw new Error("Restore verification only accepts a loopback test database.");
  const temp = await mkdtemp(path.join(tmpdir(), "herbal-restore-check-"));
  const body = path.join(temp, "data.archive");
  const database = `herbal_restore_${Date.now()}_${randomUUID().slice(0, 8)}`;
  let created = false;
  try {
    const { manifest, archiveOffset } = await decryptArchive(source, body, password);
    if (manifest.format !== "herbal-app-data-v1" || JSON.stringify(manifest.source_files) !== JSON.stringify(sourceFiles())) throw new Error(`Backup schema differs from this checkout. Use the original source revision ${manifest.commit || "recorded with the backup"}.`);
    if (!Array.isArray(manifest.users) || manifest.users.some((id) => !/^[a-f0-9-]{36}$/i.test(id))) throw new Error("Invalid user identifiers in the backup manifest.");
    await sql(`create database ${quote(database)};`, { ...pg, PGDATABASE: "postgres" }); created = true;
    const target = { ...pg, PGDATABASE: database };
    for (const { file } of sourceFiles()) await sql(readFileSync(path.join(ROOT, file), "utf8"), target);
    if (manifest.users.length) await sql(`insert into auth.users(id) values ${manifest.users.map((id) => `('${id}')`).join(",")};`, target);
    const restore = command("pg_restore", ["--exit-on-error", "--data-only", "--disable-triggers", "--no-owner", "--no-acl", `--dbname=${database}`], target);
    await pipeline(createReadStream(body, { start: archiveOffset }), restore.child.stdin); await restore.done;
    for (const table of manifest.tables) {
      if (!["public", "private"].includes(table.schema)) throw new Error("Unexpected schema in backup manifest.");
      const actual = JSON.parse(await sql(`${tableDigestQuery(table.schema, table.table)};`, target));
      if (actual.rows !== table.rows || actual.checksum !== table.checksum) throw new Error(`Restored data differs in ${table.schema}.${table.table}.`);
    }
    await sql(`do $$ declare item record; begin for item in select ns.nspname, rel.relname, c.conname, regexp_replace(pg_get_constraintdef(c.oid), ' NOT VALID$', '') definition from pg_constraint c join pg_class rel on rel.oid=c.conrelid join pg_namespace ns on ns.oid=rel.relnamespace where c.contype='f' and ns.nspname in ('public','private') loop execute format('alter table %I.%I drop constraint %I',item.nspname,item.relname,item.conname); execute format('alter table %I.%I add constraint %I %s not valid',item.nspname,item.relname,item.conname,item.definition); execute format('alter table %I.%I validate constraint %I',item.nspname,item.relname,item.conname); end loop; end $$;`, target);
    console.log(`Isolated restore verified: ${manifest.tables.length} table counts, row checksums and foreign keys match.`);
  } finally {
    try { if (created && /^herbal_restore_\d+_[a-f0-9-]+$/.test(database)) await sql(`drop database ${quote(database)} with (force);`, { ...pg, PGDATABASE: "postgres" }); }
    finally { await rm(body, { force: true }); await rmdir(temp); }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const mode = process.argv[2], file = path.resolve(process.argv[3] || ".backups/daily.hcb");
    const password = process.env.HERBAL_BACKUP_ENCRYPTION_KEY || "";
    if (password.length < 32) throw new Error("HERBAL_BACKUP_ENCRYPTION_KEY must contain a random key of at least 32 characters.");
    if (mode === "backup") await backup(file, password, connectionEnvironment(process.env.HERBAL_BACKUP_DATABASE_URL));
    else if (mode === "verify") await verifyRestore(file, password, connectionEnvironment(process.env.HERBAL_RESTORE_DATABASE_URL, true));
    else throw new Error("Usage: node scripts/backup-db.mjs backup|verify FILE.hcb");
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
