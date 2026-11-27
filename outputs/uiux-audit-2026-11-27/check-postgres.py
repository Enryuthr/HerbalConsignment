"""Run the repo's SQL assertions in a new Windows PostgreSQL cluster."""
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile
import time


root = Path(__file__).resolve().parents[2]
binary_dir = Path("C:/Program Files/PostgreSQL/18/bin")
run_dir = Path(tempfile.mkdtemp(prefix="herbal-uiux-audit-pg-")).resolve()
data_dir = run_dir / "data"
password_file = run_dir / "initial-password"
password = secrets.token_urlsafe(28)
environment = {"PGPASSWORD": password, "PGCONNECT_TIMEOUT": "2",
               "PGOPTIONS": "-c client_min_messages=warning"}


def command(name, *arguments, **kwargs):
    return subprocess.run(
        [str(binary_dir / f"{name}.exe"), *map(str, arguments)],
        env={**os.environ, **environment}, capture_output=True, text=True,
        encoding="utf-8", errors="replace", creationflags=subprocess.CREATE_NO_WINDOW,
        **kwargs
    )


def require(result, label):
    if result.returncode:
        raise RuntimeError(f"{label}\n{result.stderr or result.stdout}")


def check_concurrency(supabase):
    source = (supabase / "tests/concurrency.mjs").read_text(encoding="utf-8")
    # Keep the SQL and assertions from the repository. Replace its Docker transport.
    replacements = [
        ("const container = process.argv[2] || 'herbal-audit-test'", "const psql = process.argv[2]"),
        ("const database = process.argv[3] || 'herbal_release_test2'", "const database = 'postgres'"),
        ("['exec', '-i', container, 'psql', ", "["),
        ("spawnSync('docker', args(sql)", "spawnSync(psql, args(sql)"),
        ("spawn('docker', args(sql)", "spawn(psql, args(sql)"),
    ]
    for original, replacement in replacements:
        if source.count(original) != 1:
            raise RuntimeError(f"Expected one database transport marker: {original}")
        source = source.replace(original, replacement)
    scenario = run_dir / "concurrency.mjs"
    scenario.write_text(source, encoding="utf-8")
    result = subprocess.run(
        ["node", str(scenario), str(binary_dir / "psql.exe")],
        env={**os.environ, **environment, "PGHOST": "127.0.0.1", "PGPORT": port},
        capture_output=True, text=True, encoding="utf-8", errors="replace",
        creationflags=subprocess.CREATE_NO_WINDOW, timeout=40
    )
    require(result, "Concurrent transactions")
    print(result.stdout.strip(), flush=True)


with socket.socket() as temporary_socket:
    temporary_socket.bind(("127.0.0.1", 0))
    port = str(temporary_socket.getsockname()[1])

password_file.write_text(password + "\n", encoding="utf-8")
try:
    require(command("initdb", "-D", data_dir, "-U", "postgres", "-A", "scram-sha-256",
                    "--pwfile", password_file, "--encoding", "UTF8", "--locale", "C",
                    "--no-instructions", timeout=60), "Initialize local database")
finally:
    password_file.unlink(missing_ok=True)

with (run_dir / "postgres.log").open("wb") as log:
    postgres = subprocess.Popen(
        [str(binary_dir / "postgres.exe"), "-D", str(data_dir),
         "-h", "127.0.0.1", "-p", port],
        stdout=log, stderr=log, creationflags=subprocess.CREATE_NO_WINDOW
    )
    psql = ("-h", "127.0.0.1", "-p", port, "-U", "postgres", "-d", "postgres",
            "-X", "-q", "-v", "ON_ERROR_STOP=1")
    try:
        for attempt in range(30):
            if postgres.poll() is not None:
                raise RuntimeError(f"Local PostgreSQL stopped early. Log at {run_dir}")
            if command("psql", *psql, "-c", "select 1", timeout=5).returncode == 0:
                break
            time.sleep(0.25)
        else:
            raise RuntimeError(f"Local PostgreSQL did not become ready. Log at {run_dir}")

        supabase = root / "supabase"
        files = [supabase / "tests/bootstrap.sql", supabase / "schema.sql",
                 *sorted((supabase / "migrations").glob("*.sql")),
                 *(supabase / f"tests/{name}_assertions.sql"
                   for name in ("transaction", "enforcement", "operational"))]
        for sql_file in files:
            require(command("psql", *psql, "-1", "-f", sql_file, timeout=40),
                    sql_file.relative_to(root))
            print("PASS", sql_file.relative_to(root), flush=True)
        check_concurrency(supabase)
    finally:
        command("pg_ctl", "-D", data_dir, "-m", "fast", "-w", "stop", timeout=18)
        if postgres.poll() is None:
            postgres.terminate()
        postgres.wait(timeout=8)

print("SQL assertions passed on isolated PostgreSQL. No production connection.")
