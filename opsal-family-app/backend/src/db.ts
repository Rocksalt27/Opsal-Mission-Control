import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import pg from 'pg'
import { fileURLToPath } from 'node:url'
import { POSTGRES_SCHEMA, SQLITE_SCHEMA } from './schema-text.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

export type SqlValue = string | number | boolean | null | Date

function sqliteParams(params: SqlValue[]): Array<string | number | null> {
  return params.map((value) => {
    if (typeof value === 'boolean') return value ? 1 : 0
    if (value instanceof Date) return value.toISOString()
    return value
  })
}

export interface Db {
  dialect: 'sqlite' | 'postgres'
  exec(sql: string): Promise<void>
  query<T extends Record<string, unknown> = Record<string, unknown>>(sql: string, params?: SqlValue[]): Promise<T[]>
  queryOne<T extends Record<string, unknown> = Record<string, unknown>>(sql: string, params?: SqlValue[]): Promise<T | undefined>
  run(sql: string, params?: SqlValue[]): Promise<void>
  close(): Promise<void>
}

function toPg(sql: string): string {
  let i = 0
  return sql.replace(/\?/g, () => `$${++i}`)
}

class SqliteDb implements Db {
  dialect = 'sqlite' as const
  constructor(private readonly db: DatabaseSync) {}

  async exec(sql: string): Promise<void> {
    this.db.exec(sql)
  }

  async query<T extends Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql)
    return stmt.all(...sqliteParams(params)) as T[]
  }

  async queryOne<T extends Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T | undefined> {
    const stmt = this.db.prepare(sql)
    return (stmt.get(...sqliteParams(params)) as T | undefined) ?? undefined
  }

  async run(sql: string, params: SqlValue[] = []): Promise<void> {
    const stmt = this.db.prepare(sql)
    stmt.run(...sqliteParams(params))
  }

  async close(): Promise<void> {
    this.db.close()
  }
}

class PostgresDb implements Db {
  dialect = 'postgres' as const
  constructor(private readonly pool: pg.Pool) {}

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql)
  }

  async query<T extends Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    const result = await this.pool.query(toPg(sql), params)
    return result.rows as T[]
  }

  async queryOne<T extends Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T | undefined> {
    const rows = await this.query<T>(sql, params)
    return rows[0]
  }

  async run(sql: string, params: SqlValue[] = []): Promise<void> {
    await this.pool.query(toPg(sql), params)
  }

  async close(): Promise<void> {
    await this.pool.end()
  }
}

export function sqlitePath(): string {
  if (process.env.SQLITE_PATH) return process.env.SQLITE_PATH
  const preferred = path.join(ROOT, 'data', 'opsal-family.sqlite')
  try {
    fs.mkdirSync(path.dirname(preferred), { recursive: true })
    fs.accessSync(path.dirname(preferred), fs.constants.W_OK)
    return preferred
  } catch {
    return path.join('/tmp', 'opsal-family.sqlite')
  }
}

export async function openDatabase(): Promise<Db> {
  const published = (process.env.CURSOR_APP_ID?.trim() ?? '') !== ''
  if (published && !(process.env.DATABASE_URL?.trim())) {
    throw new Error('DATABASE_URL is not set: declare the database in cursor-app.json and publish again')
  }

  if (process.env.DATABASE_URL) {
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
    const db = new PostgresDb(pool)
    const ready = await db.queryOne("SELECT to_regclass('public.users') as name")
    if (!ready?.name) {
      await db.exec(POSTGRES_SCHEMA)
    }
    await db.exec(`
      ALTER TABLE sessions DROP CONSTRAINT IF EXISTS sessions_auth_method_check;
      ALTER TABLE sessions ADD CONSTRAINT sessions_auth_method_check
        CHECK (auth_method IN ('passkey', 'google', 'magic_link', 'password'));
      ALTER TABLE dispatch_approvals ADD COLUMN IF NOT EXISTS chosen_option jsonb;
      CREATE TABLE IF NOT EXISTS bot_credentials (
        bot_id text PRIMARY KEY REFERENCES bot_sources(id),
        secret text NOT NULL
      );
    `)
    // Each ADD VALUE commits on its own. Postgres cannot use a new enum label
    // in the same transaction that adds it, and seed writes these slot ids next.
    await db.exec(`ALTER TYPE module_slot_id ADD VALUE IF NOT EXISTS 'meals'`)
    await db.exec(`ALTER TYPE module_slot_id ADD VALUE IF NOT EXISTS 'healthcare'`)
    await db.exec(`
      ALTER TABLE module_slots DROP CONSTRAINT IF EXISTS module_slots_suggested_fill_phase_check;
      ALTER TABLE module_slots ADD CONSTRAINT module_slots_suggested_fill_phase_check
        CHECK (suggested_fill_phase IS NULL OR suggested_fill_phase BETWEEN 1 AND 9);
    `)
    const itemId = await db.queryOne<{ data_type: string }>(
      "SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'module_items' AND column_name = 'id'",
    )
    if (itemId?.data_type === 'uuid') {
      await db.exec(`
        ALTER TABLE module_items ALTER COLUMN id DROP DEFAULT;
        ALTER TABLE module_items ALTER COLUMN id TYPE text USING id::text;
      `)
    }
    return db
  }

  const file = sqlitePath()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const sqlite = new DatabaseSync(file)
  sqlite.exec('PRAGMA foreign_keys = ON;')
  const db = new SqliteDb(sqlite)
  await db.exec(SQLITE_SCHEMA)
  await db.exec(`
    CREATE TABLE IF NOT EXISTS bot_credentials (
      bot_id TEXT PRIMARY KEY REFERENCES bot_sources(id),
      secret TEXT NOT NULL
    );
  `)
  return db
}

export function jsonParam(db: Db, value: unknown): string {
  void db
  return JSON.stringify(value ?? null)
}
