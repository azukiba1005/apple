/**
 * ローカル開発サーバー (Vite dev / preview) および統合テスト用の Cloudflare D1 互換 SQLite アダプタ
 * Node.js 標準の `node:sqlite` (DatabaseSync) をラップし、Cloudflare D1 の
 * `.prepare(sql).bind(...).first() / .all() / .run()` および `.batch([...])` を完全再現する。
 */
import { mkdirSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Cloudflare D1 の `?1`, `?2` 位置パラメータと通常の `?` の両方を `node:sqlite` で安全にバインドできるよう変換
 */
function bindOrderedParams(sql, args) {
  if (!args || args.length === 0) return { sql, values: [] };
  if (/\?\d+/.test(sql)) {
    const expanded = [];
    const normalizedSql = sql.replace(/\?(\d+)/g, (_, idxStr) => {
      const idx = Number(idxStr) - 1;
      expanded.push(args[idx] === undefined ? null : args[idx]);
      return '?';
    });
    return { sql: normalizedSql, values: expanded };
  }
  return {
    sql,
    values: args.map((v) => (v === undefined ? null : v)),
  };
}

class LocalD1PreparedStatement {
  constructor(sqlite, sql, boundArgs = []) {
    this._sqlite = sqlite;
    this._sql = sql;
    this._args = boundArgs;
  }

  bind(...args) {
    return new LocalD1PreparedStatement(this._sqlite, this._sql, args);
  }

  async first(colName) {
    const { sql, values } = bindOrderedParams(this._sql, this._args);
    const stmt = this._sqlite.prepare(sql);
    const row = stmt.get(...values) ?? null;
    if (!row) return null;
    return colName ? (row[colName] ?? null) : row;
  }

  async all() {
    const { sql, values } = bindOrderedParams(this._sql, this._args);
    const stmt = this._sqlite.prepare(sql);
    const isReader = /^\s*(SELECT|PRAGMA|WITH)\b/i.test(sql);
    if (isReader) {
      const results = stmt.all(...values);
      return { success: true, results, meta: {} };
    }
    const info = stmt.run(...values);
    return {
      success: true,
      results: [],
      meta: { changes: Number(info.changes ?? 0), last_row_id: Number(info.lastInsertRowid ?? 0) },
    };
  }

  async run() {
    const { sql, values } = bindOrderedParams(this._sql, this._args);
    const stmt = this._sqlite.prepare(sql);
    const info = stmt.run(...values);
    return {
      success: true,
      results: [],
      meta: { changes: Number(info.changes ?? 0), last_row_id: Number(info.lastInsertRowid ?? 0) },
    };
  }
}

export function createLocalD1Database(dbFilePath = ':memory:', migrationsDirOrFile = 'migrations') {
  if (dbFilePath !== ':memory:') {
    mkdirSync(dirname(dbFilePath), { recursive: true });
  }
  const sqlite = new DatabaseSync(dbFilePath);
  sqlite.exec('PRAGMA journal_mode = WAL;');
  if (migrationsDirOrFile && existsSync(migrationsDirOrFile)) {
    if (migrationsDirOrFile.endsWith('.sql')) {
      sqlite.exec(readFileSync(migrationsDirOrFile, 'utf8'));
    } else {
      const files = readdirSync(migrationsDirOrFile)
        .filter((f) => f.endsWith('.sql'))
        .sort();
      for (const f of files) {
        sqlite.exec(readFileSync(join(migrationsDirOrFile, f), 'utf8'));
      }
    }
  }

  return {
    prepare(sql) {
      return new LocalD1PreparedStatement(sqlite, sql);
    },
    async batch(statements) {
      const out = [];
      sqlite.exec('BEGIN IMMEDIATE;');
      try {
        for (const st of statements) {
          out.push(await st.all());
        }
        sqlite.exec('COMMIT;');
        return out;
      } catch (err) {
        try {
          sqlite.exec('ROLLBACK;');
        } catch {
          /* ignore */
        }
        throw err;
      }
    },
    async exec(rawSql) {
      sqlite.exec(rawSql);
      return { count: 1, duration: 0 };
    },
    _close() {
      sqlite.close();
    },
  };
}
