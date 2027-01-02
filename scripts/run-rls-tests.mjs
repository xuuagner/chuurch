#!/usr/bin/env node
/**
 * Apply chuurch SQL migrations to a real Postgres instance and run RLS checks.
 * Covers 001 through 004, including Updates permissions.
 *
 * Usage:
 *   npm run test:rls
 *
 * Optional env:
 *   CHUURCH_RLS_DB  database name (default: chuurch_rls_test)
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dbName = process.env.CHUURCH_RLS_DB || "chuurch_rls_test";

function run(command, args) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    const detail = [result.stdout, result.stderr].filter(Boolean).join("\n");
    throw new Error(`${command} ${args.join(" ")} failed:\n${detail}`);
  }
  return result;
}

function canConnectAsPostgres() {
  const result = spawnSync("sudo", ["-u", "postgres", "psql", "-d", "postgres", "-c", "select 1"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return result.status === 0;
}

function psql(database, extraArgs) {
  if (canConnectAsPostgres()) {
    return run("sudo", ["-u", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-d", database, ...extraArgs]);
  }
  return run("psql", ["-v", "ON_ERROR_STOP=1", "-d", database, ...extraArgs]);
}

function ensureCluster() {
  const ready = spawnSync("pg_isready", [], { encoding: "utf8" });
  if (ready.status === 0) return;

  spawnSync("sudo", ["pg_ctlcluster", "16", "main", "start"], { encoding: "utf8" });
  const retry = spawnSync("pg_isready", [], { encoding: "utf8" });
  if (retry.status !== 0) {
    throw new Error("PostgreSQL is not running and could not be started.");
  }
}

function recreateDatabase() {
  psql("postgres", [
    "-c",
    `select pg_terminate_backend(pid) from pg_stat_activity where datname = '${dbName}' and pid <> pg_backend_pid();`,
  ]);
  psql("postgres", ["-c", `drop database if exists ${dbName};`]);
  psql("postgres", ["-c", `create database ${dbName};`]);
}

function main() {
  ensureCluster();
  recreateDatabase();

  const files = [
    path.join(root, "supabase/tests/00_supabase_stubs.sql"),
    path.join(root, "supabase/migrations/001_initial_schema.sql"),
    path.join(root, "supabase/migrations/002_production_rls.sql"),
    path.join(root, "supabase/migrations/002_production_rls.sql"),
    path.join(root, "supabase/migrations/003_profile_avatars.sql"),
    path.join(root, "supabase/migrations/003_profile_avatars.sql"),
    path.join(root, "supabase/migrations/004_updates.sql"),
    path.join(root, "supabase/migrations/004_updates.sql"),
    path.join(root, "supabase/tests/rls_verification.sql"),
  ];

  for (const file of files) {
    console.log(`Applying ${path.relative(root, file)}`);
    const result = psql(dbName, ["-f", file]);
    if (result.stdout.trim()) process.stdout.write(result.stdout);
    if (result.stderr.trim()) process.stderr.write(result.stderr);
  }

  const summary = psql(dbName, [
    "-At",
    "-c",
    "select count(*) filter (where passed) || '/' || count(*) || ' passed' from public.rls_test_results;",
  ]);
  const failed = psql(dbName, [
    "-At",
    "-c",
    "select name || ': ' || detail from public.rls_test_results where not passed order by id;",
  ]);
  const listing = psql(dbName, [
    "-c",
    "select id, case when passed then 'PASS' else 'FAIL' end as result, name, detail from public.rls_test_results order by id;",
  ]);

  process.stdout.write(listing.stdout);
  console.log(`RLS verification: ${summary.stdout.trim()}`);
  if (failed.stdout.trim()) {
    console.error(failed.stdout.trim());
    process.exit(1);
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
