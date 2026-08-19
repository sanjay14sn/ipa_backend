/**
 * SQL migration runner (umzug + pg) for src/db/migrations/*.sql.
 *
 * Usage:
 *   node scripts/migrate.cjs up        # default: apply pending migrations in filename order
 *   node scripts/migrate.cjs status    # list executed / pending
 *   node scripts/migrate.cjs baseline  # mark every .sql on disk as executed WITHOUT running it
 *                                      # (refuses when schema_migrations is non-empty unless --force)
 *   node scripts/migrate.cjs baseline --through <filename>
 *                                      # mark only files <= <filename> (lexical) as executed.
 *                                      # USE THIS on existing environments (dev/prod) that predate
 *                                      # the runner: baseline through the last hand-applied file
 *                                      # (20260706120000-agreement-add-signed-pdf-path.sql), then
 *                                      # `npm run migrate` applies everything newer for real.
 *
 * DB env (same conventions as scripts/seed-sample-admin.cjs and
 * src/infrastructure/database/sequelize.factory.ts): DB_HOST, DB_PORT,
 * DB_USERNAME, DB_PASSWORD, DB_NAME; SSL enabled unless DB_SSL=false.
 *
 * Conventions this repo commits to:
 * - The 49 pre-runner files are a DELTA series, not a zero-bootstrap: a fresh
 *   environment is created via sequelize.sync() (dev boot), then
 *   `npm run migrate:baseline`, then `npm run migrate` for everything newer.
 * - Ledger: schema_migrations(name TEXT PRIMARY KEY, "executedAt" TIMESTAMPTZ).
 *   Forward-only — no down migrations.
 * - Each file executes as ONE multi-statement pg query with NO wrapper
 *   transaction added by the runner (pre-runner files carry their own
 *   BEGIN/COMMIT where needed). NEW multi-statement migrations must include
 *   explicit BEGIN/COMMIT.
 * - Every model change ships a paired .sql migration (dev sync creates new
 *   tables but NOT new columns on existing tables — exercise column
 *   migrations locally via `npm run migrate`).
 */

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { Umzug } = require('umzug');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'src', 'db', 'migrations');

function createClient() {
  return new Client({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || '1234',
    database: process.env.DB_NAME || 'ipa_new',
    ssl: process.env.DB_SSL !== 'false' ? { rejectUnauthorized: false } : false,
  });
}

/** All .sql files, explicit lexical sort — execution and baseline order. */
function listMigrationFiles() {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

async function ensureLedger(client) {
  await client.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name TEXT PRIMARY KEY,
       "executedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`,
  );
}

/** Custom umzug storage over the shared pg client (ledger = schema_migrations). */
function createStorage(client) {
  return {
    async executed() {
      const { rows } = await client.query(
        'SELECT name FROM schema_migrations ORDER BY name',
      );
      return rows.map((r) => r.name);
    },
    async logMigration({ name }) {
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [
        name,
      ]);
    },
    async unlogMigration({ name }) {
      await client.query('DELETE FROM schema_migrations WHERE name = $1', [
        name,
      ]);
    },
  };
}

function createUmzug(client) {
  return new Umzug({
    migrations: listMigrationFiles().map((name) => ({
      name, // ledger key = basename, e.g. 20250518120000-create-program-requests.sql
      path: path.join(MIGRATIONS_DIR, name),
      up: async () => {
        const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8');
        // One multi-statement query; no wrapper transaction (see header).
        await client.query(sql);
      },
    })),
    context: client,
    storage: createStorage(client),
    logger: console,
  });
}

async function up(client) {
  const applied = await createUmzug(client).up();
  if (applied.length === 0) {
    console.log('Already up to date — no pending migrations.');
  } else {
    console.log(`Applied ${applied.length} migration(s):`);
    for (const m of applied) console.log(`  ${m.name}`);
  }
}

async function status(client) {
  const umzug = createUmzug(client);
  const executed = await umzug.executed();
  const pending = await umzug.pending();
  console.log(`Executed (${executed.length}):`);
  for (const m of executed) console.log(`  ${m.name}`);
  console.log(`Pending (${pending.length}):`);
  for (const m of pending) console.log(`  ${m.name}`);
}

async function baseline(client, force, through) {
  const { rows } = await client.query(
    'SELECT COUNT(*)::int AS count FROM schema_migrations',
  );
  if (rows[0].count > 0 && !force) {
    console.error(
      `Refusing to baseline: schema_migrations already has ${rows[0].count} row(s). ` +
        'Re-run with --force to insert missing rows anyway.',
    );
    process.exitCode = 1;
    return;
  }
  let files = listMigrationFiles();
  if (through) {
    if (!files.includes(through)) {
      console.error(
        `--through file "${through}" not found in ${MIGRATIONS_DIR}.`,
      );
      process.exitCode = 1;
      return;
    }
    files = files.filter((name) => name <= through);
  }
  let inserted = 0;
  for (const name of files) {
    const res = await client.query(
      'INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING',
      [name],
    );
    inserted += res.rowCount;
  }
  console.log(
    `Baseline complete: ${inserted} of ${files.length} file(s) recorded as executed (not run)` +
      (through ? ` (through ${through})` : '') +
      '.',
  );
}

async function main() {
  const args = process.argv.slice(2);
  const throughIdx = args.indexOf('--through');
  const through = throughIdx !== -1 ? args[throughIdx + 1] : undefined;
  const positional = args.filter(
    (a, i) =>
      !a.startsWith('--') && (throughIdx === -1 || i !== throughIdx + 1),
  );
  const command = positional[0] || 'up';
  const force = args.includes('--force');

  if (!['up', 'status', 'baseline'].includes(command)) {
    console.error(
      `Unknown command "${command}". Usage: node scripts/migrate.cjs [up|status|baseline] [--force] [--through <filename>]`,
    );
    process.exit(1);
  }
  if (through !== undefined && (command !== 'baseline' || !through)) {
    console.error('--through requires the baseline command and a filename.');
    process.exit(1);
  }

  const client = createClient();
  await client.connect();
  console.log(
    `Connected to ${process.env.DB_NAME || 'ipa_new'} (migrations: ${MIGRATIONS_DIR})`,
  );
  try {
    await ensureLedger(client);
    if (command === 'up') await up(client);
    else if (command === 'status') await status(client);
    else await baseline(client, force, through);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Migration runner failed:');
  console.error(err);
  process.exit(1);
});
