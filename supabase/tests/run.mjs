import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));
const container = process.env.HERBAL_TEST_CONTAINER || "herbal-operations-20261101";
const database = `herbal_feature_${Date.now()}`;
function docker(args, input) {
  const result = spawnSync("docker", ["exec", "-i", "-e", "PGOPTIONS=-c client_min_messages=warning", container, ...args], { input, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== 0) throw new Error((result.stderr || result.stdout || result.error?.message || "Database test failed").slice(-5000));
  return result.stdout;
}
docker(["createdb", "-U", "postgres", database]);
for (const file of ["supabase/tests/bootstrap.sql", "supabase/schema.sql", ...readdirSync(path.join(root, "supabase/migrations")).filter((file) => file.endsWith(".sql")).sort().map((file) => `supabase/migrations/${file}`), "supabase/tests/transaction_assertions.sql", "supabase/tests/enforcement_assertions.sql", "supabase/tests/operational_assertions.sql"]) {
  docker(["psql", "-X", "-1", "-q", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", database], readFileSync(path.join(root, file), "utf8"));
  console.log(`PASS ${file}`);
}
const destination = path.join(root, "outputs/improvements-2026-11-01/database-test.json");
mkdirSync(path.dirname(destination), { recursive: true });
writeFileSync(destination, JSON.stringify({ container, database, passed: true }, null, 2));
console.log(`Isolated database tests passed: ${database}`);
