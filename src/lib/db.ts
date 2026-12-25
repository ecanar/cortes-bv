import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import type {
  Account,
  AccountSummary,
  AccountType,
  AppSettingsPublic,
  ImportBatch,
  ParsedExcelRow,
  Transaction,
} from "@/types";
import { hashSecret } from "./auth";

export interface StoredSettings {
  pinHash: string;
  adminPasswordHash: string;
  hasCustomPin: boolean;
  hasCustomAdminPassword: boolean;
}

export interface BackupPayload {
  exportedAt: string;
  version: number;
  accounts: Account[];
  batches: ImportBatch[];
  transactions: Transaction[];
}

export interface TransactionQueryOptions {
  month?: string; // "YYYY-MM" o vacío para listado total
  noteQuery?: string;
  amountQuery?: string;
}

export interface UndoResult {
  undone: boolean;
  requiresConfirmation?: boolean;
  notesCount?: number;
  batch?: ImportBatch;
  message: string;
}

const DEFAULT_ACCOUNTS_SEED: Omit<Account, "createdAt">[] = [
  { id: "acc-a1", name: "Programado", type: "ahorro", color: "#1D4ED8", fileCode: "PROG", sortOrder: 1 },
  { id: "acc-a2", name: "Producto", type: "ahorro", color: "#15803D", fileCode: "PROD", sortOrder: 2 },
  { id: "acc-a3", name: "Delivery", type: "ahorro", color: "#0F766E", fileCode: "DELI", sortOrder: 3 },
  { id: "acc-c2", name: "Corriente 3134", type: "corriente", color: "#C2410C", fileCode: "C3134", sortOrder: 4 },
  { id: "acc-c1", name: "Corriente 3336", type: "corriente", color: "#7E22CE", fileCode: "C3336", sortOrder: 5 },
];

function getDefaultPin(): string {
  return process.env.DEFAULT_TABLET_PIN || "1234";
}

function getDefaultAdminPassword(): string {
  return process.env.DEFAULT_ADMIN_PASSWORD || "admin1234";
}

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

function matchesAmountFilter(tx: Transaction, amountQuery: string): boolean {
  const cleaned = amountQuery.replace(/[\s,$]/g, "").trim();
  if (!cleaned) return true;
  const num = Number(cleaned.replace(",", "."));
  const debStr = (tx.debitoCents / 100).toFixed(2);
  const credStr = (tx.creditoCents / 100).toFixed(2);

  if (Number.isFinite(num) && num > 0) {
    const targetCents = Math.round(num * 100);
    // Coincidencia exacta en centavos, o parte entera si el usuario escribió ej. "460"
    if (tx.debitoCents === targetCents || tx.creditoCents === targetCents) {
      return true;
    }
    if (!cleaned.includes(".") && !cleaned.includes(",")) {
      return (
        Math.floor(tx.debitoCents / 100) === Math.floor(num) ||
        Math.floor(tx.creditoCents / 100) === Math.floor(num)
      );
    }
  }

  return (
    (tx.debitoCents > 0 && debStr.includes(cleaned)) ||
    (tx.creditoCents > 0 && credStr.includes(cleaned))
  );
}

function filterAndSortTransactions(
  allForAccount: Transaction[],
  opts: TransactionQueryOptions
): { transactions: Transaction[]; availableMonths: string[] } {
  const monthSet = new Set<string>();
  for (const tx of allForAccount) {
    if (tx.txDate && tx.txDate.length >= 7) {
      monthSet.add(tx.txDate.slice(0, 7));
    }
  }
  const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

  let list = allForAccount;

  const isMonthly = Boolean(opts.month && /^\d{4}-\d{2}$/.test(opts.month));
  if (isMonthly && opts.month) {
    list = list.filter((tx) => tx.txDate.startsWith(opts.month!));
  }

  if (opts.noteQuery && opts.noteQuery.trim() !== "") {
    const raw = opts.noteQuery.trim();
    if (raw.toLowerCase() === "__con_nota__") {
      list = list.filter((tx) => tx.note.trim().length > 0);
    } else {
      const normalizeText = (s: string) =>
        String(s ?? "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();
      const tokens = normalizeText(raw).split(" ").filter(Boolean);
      list = list.filter((tx) => {
        const haystack = normalizeText(`${tx.note ?? ""} ${tx.description ?? ""}`);
        return tokens.every((tok) => haystack.includes(tok));
      });
    }
  }

  if (opts.amountQuery && opts.amountQuery.trim() !== "") {
    list = list.filter((tx) => matchesAmountFilter(tx, opts.amountQuery!));
  }

  // Regla de orden:
  // - Listado mensual (filtro de mes activo): menor a mayor (1ero a fin de mes) -> seq ASC
  // - Listado total (sin filtro de mes): más reciente a más antiguo -> seq DESC
  const sorted = [...list].sort((a, b) => (isMonthly ? a.seq - b.seq : b.seq - a.seq));

  return { transactions: sorted, availableMonths };
}

// ============================================================
// ADAPTADOR LOCAL (archivo JSON atómico en .data/cortesbv-db.json)
// ============================================================
interface LocalDbData {
  settings: StoredSettings;
  accounts: Account[];
  batches: ImportBatch[];
  transactions: Transaction[];
}

const LOCAL_DB_PATH = path.join(process.cwd(), ".data", "cortesbv-db.json");

function readLocalDb(): LocalDbData {
  if (fs.existsSync(LOCAL_DB_PATH)) {
    const raw = fs.readFileSync(LOCAL_DB_PATH, "utf8");
    return JSON.parse(raw) as LocalDbData;
  }

  const now = new Date().toISOString();
  const initial: LocalDbData = {
    settings: {
      pinHash: hashSecret(getDefaultPin()),
      adminPasswordHash: hashSecret(getDefaultAdminPassword()),
      hasCustomPin: false,
      hasCustomAdminPassword: false,
    },
    accounts: DEFAULT_ACCOUNTS_SEED.map((a) => ({ ...a, createdAt: now })),
    batches: [],
    transactions: [],
  };
  writeLocalDb(initial);
  return initial;
}

function writeLocalDb(data: LocalDbData): void {
  const dir = path.dirname(LOCAL_DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${LOCAL_DB_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpPath, LOCAL_DB_PATH);
}

// ============================================================
// ADAPTADOR NEON POSTGRESQL (producción en Vercel + Neon)
// ============================================================
let neonSchemaReady = false;

function getNeonSql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL no configurado");
  return neon(url);
}

async function ensureNeonSchema(): Promise<void> {
  if (neonSchemaReady) return;
  const sql = getNeonSql();

  await sql`
    CREATE TABLE IF NOT EXISTS app_settings (
      id TEXT PRIMARY KEY,
      pin_hash TEXT NOT NULL,
      admin_password_hash TEXT NOT NULL,
      has_custom_pin BOOLEAN NOT NULL DEFAULT FALSE,
      has_custom_admin_password BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      color TEXT NOT NULL,
      file_code TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS import_batches (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      row_count INTEGER NOT NULL,
      first_date TEXT,
      last_date TEXT,
      previous_balance_cents BIGINT,
      new_balance_cents BIGINT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      batch_id TEXT NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      tx_date TEXT NOT NULL,
      oficina TEXT NOT NULL DEFAULT '',
      doc_number TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      debito_cents BIGINT NOT NULL DEFAULT 0,
      credito_cents BIGINT NOT NULL DEFAULT 0,
      saldo_cents BIGINT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`CREATE INDEX IF NOT EXISTS idx_tx_account_seq ON transactions (account_id, seq)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_tx_account_date ON transactions (account_id, tx_date)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_tx_batch ON transactions (batch_id)`;

  // Sembrar settings si no existen
  const settingsRows = await sql`SELECT id FROM app_settings WHERE id = 'default' LIMIT 1`;
  if (settingsRows.length === 0) {
    const pinHash = hashSecret(getDefaultPin());
    const adminHash = hashSecret(getDefaultAdminPassword());
    await sql`
      INSERT INTO app_settings (id, pin_hash, admin_password_hash, has_custom_pin, has_custom_admin_password)
      VALUES ('default', ${pinHash}, ${adminHash}, FALSE, FALSE)
      ON CONFLICT (id) DO NOTHING
    `;
  }

  // Sembrar las 5 cuentas iniciales si la tabla está vacía
  const accCount = await sql`SELECT COUNT(*)::int AS cnt FROM accounts`;
  if (Number(accCount[0]?.cnt ?? 0) === 0) {
    for (const acc of DEFAULT_ACCOUNTS_SEED) {
      await sql`
        INSERT INTO accounts (id, name, type, color, file_code, sort_order)
        VALUES (${acc.id}, ${acc.name}, ${acc.type}, ${acc.color}, ${acc.fileCode}, ${acc.sortOrder})
        ON CONFLICT (id) DO NOTHING
      `;
    }
  }

  neonSchemaReady = true;
}

function isNeonEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

// ============================================================
// API UNIFICADA DE REPOSITORIO
// ============================================================
export const db = {
  storageMode(): "neon" | "local" {
    return isNeonEnabled() ? "neon" : "local";
  },

  async getSettings(): Promise<StoredSettings> {
    if (!isNeonEnabled()) {
      return readLocalDb().settings;
    }
    await ensureNeonSchema();
    const sql = getNeonSql();
    const rows = await sql`
      SELECT pin_hash, admin_password_hash, has_custom_pin, has_custom_admin_password
      FROM app_settings WHERE id = 'default' LIMIT 1
    `;
    const r = rows[0];
    return {
      pinHash: String(r.pin_hash),
      adminPasswordHash: String(r.admin_password_hash),
      hasCustomPin: Boolean(r.has_custom_pin),
      hasCustomAdminPassword: Boolean(r.has_custom_admin_password),
    };
  },

  async getPublicSettings(): Promise<AppSettingsPublic> {
    const s = await this.getSettings();
    return {
      hasCustomPin: s.hasCustomPin,
      hasCustomAdminPassword: s.hasCustomAdminPassword,
      storageMode: this.storageMode(),
    };
  },

  async updateSettings(patch: { newPin?: string; newAdminPassword?: string }): Promise<void> {
    if (!isNeonEnabled()) {
      const data = readLocalDb();
      if (patch.newPin) {
        data.settings.pinHash = hashSecret(patch.newPin);
        data.settings.hasCustomPin = true;
      }
      if (patch.newAdminPassword) {
        data.settings.adminPasswordHash = hashSecret(patch.newAdminPassword);
        data.settings.hasCustomAdminPassword = true;
      }
      writeLocalDb(data);
      return;
    }
    await ensureNeonSchema();
    const sql = getNeonSql();
    if (patch.newPin) {
      const h = hashSecret(patch.newPin);
      await sql`
        UPDATE app_settings
        SET pin_hash = ${h}, has_custom_pin = TRUE, updated_at = NOW()
        WHERE id = 'default'
      `;
    }
    if (patch.newAdminPassword) {
      const h = hashSecret(patch.newAdminPassword);
      await sql`
        UPDATE app_settings
        SET admin_password_hash = ${h}, has_custom_admin_password = TRUE, updated_at = NOW()
        WHERE id = 'default'
      `;
    }
  },

  async listAccounts(): Promise<Account[]> {
    if (!isNeonEnabled()) {
      return [...readLocalDb().accounts].sort((a, b) => a.sortOrder - b.sortOrder);
    }
    await ensureNeonSchema();
    const sql = getNeonSql();
    const rows = await sql`
      SELECT id, name, type, color, file_code, sort_order, created_at
      FROM accounts
      ORDER BY sort_order ASC, created_at ASC
    `;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      type: (r.type === "corriente" ? "corriente" : "ahorro") as AccountType,
      color: String(r.color),
      fileCode: String(r.file_code ?? ""),
      sortOrder: Number(r.sort_order ?? 0),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  },

  async listAccountSummaries(): Promise<AccountSummary[]> {
    const accounts = await this.listAccounts();

    if (!isNeonEnabled()) {
      const data = readLocalDb();
      return accounts.map((acc) => {
        const txs = data.transactions
          .filter((t) => t.accountId === acc.id)
          .sort((a, b) => b.seq - a.seq);
        const batches = data.batches
          .filter((b) => b.accountId === acc.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        const latest = txs[0] ?? null;
        const lastBatch = batches[0] ?? null;
        return {
          ...acc,
          latestBalanceCents: latest ? latest.saldoCents : null,
          latestTxDate: latest ? latest.txDate : null,
          lastImportAt: lastBatch ? lastBatch.createdAt : null,
          transactionCount: txs.length,
          lastBatch,
        };
      });
    }

    await ensureNeonSchema();
    const sql = getNeonSql();

    const latestTxs = await sql`
      SELECT DISTINCT ON (account_id)
        account_id, saldo_cents, tx_date
      FROM transactions
      ORDER BY account_id, seq DESC
    `;
    const txCounts = await sql`
      SELECT account_id, COUNT(*)::int AS cnt
      FROM transactions
      GROUP BY account_id
    `;
    const latestBatches = await sql`
      SELECT DISTINCT ON (account_id)
        id, account_id, file_name, row_count, first_date, last_date,
        previous_balance_cents, new_balance_cents, created_at
      FROM import_batches
      ORDER BY account_id, created_at DESC
    `;

    const latestTxMap = new Map(latestTxs.map((r) => [String(r.account_id), r]));
    const countMap = new Map(txCounts.map((r) => [String(r.account_id), Number(r.cnt)]));
    const batchMap = new Map(
      latestBatches.map((r) => [
        String(r.account_id),
        {
          id: String(r.id),
          accountId: String(r.account_id),
          fileName: String(r.file_name),
          rowCount: Number(r.row_count),
          firstDate: r.first_date ? String(r.first_date) : null,
          lastDate: r.last_date ? String(r.last_date) : null,
          previousBalanceCents:
            r.previous_balance_cents !== null ? Number(r.previous_balance_cents) : null,
          newBalanceCents: r.new_balance_cents !== null ? Number(r.new_balance_cents) : null,
          createdAt: new Date(String(r.created_at)).toISOString(),
        } as ImportBatch,
      ])
    );

    return accounts.map((acc) => {
      const latest = latestTxMap.get(acc.id);
      const lastBatch = batchMap.get(acc.id) ?? null;
      return {
        ...acc,
        latestBalanceCents: latest ? Number(latest.saldo_cents) : null,
        latestTxDate: latest ? String(latest.tx_date) : null,
        lastImportAt: lastBatch ? lastBatch.createdAt : null,
        transactionCount: countMap.get(acc.id) ?? 0,
        lastBatch,
      };
    });
  },

  async getAccountById(id: string): Promise<Account | null> {
    const accounts = await this.listAccounts();
    return accounts.find((a) => a.id === id) ?? null;
  },

  async createAccount(input: {
    name: string;
    type: AccountType;
    color: string;
    fileCode: string;
  }): Promise<Account> {
    const existing = await this.listAccounts();
    const maxOrder = existing.reduce((m, a) => Math.max(m, a.sortOrder), 0);
    const acc: Account = {
      id: makeId("acc"),
      name: input.name.trim(),
      type: input.type,
      color: input.color,
      fileCode: input.fileCode.trim().toUpperCase(),
      sortOrder: maxOrder + 1,
      createdAt: new Date().toISOString(),
    };

    if (!isNeonEnabled()) {
      const data = readLocalDb();
      data.accounts.push(acc);
      writeLocalDb(data);
      return acc;
    }

    await ensureNeonSchema();
    const sql = getNeonSql();
    await sql`
      INSERT INTO accounts (id, name, type, color, file_code, sort_order, created_at)
      VALUES (${acc.id}, ${acc.name}, ${acc.type}, ${acc.color}, ${acc.fileCode}, ${acc.sortOrder}, ${acc.createdAt})
    `;
    return acc;
  },

  async updateAccount(
    id: string,
    patch: Partial<Pick<Account, "name" | "type" | "color" | "fileCode" | "sortOrder">>
  ): Promise<Account | null> {
    if (!isNeonEnabled()) {
      const data = readLocalDb();
      const idx = data.accounts.findIndex((a) => a.id === id);
      if (idx === -1) return null;
      const cur = data.accounts[idx];
      const updated: Account = {
        ...cur,
        name: patch.name !== undefined ? patch.name.trim() : cur.name,
        type: patch.type !== undefined ? patch.type : cur.type,
        color: patch.color !== undefined ? patch.color : cur.color,
        fileCode:
          patch.fileCode !== undefined ? patch.fileCode.trim().toUpperCase() : cur.fileCode,
        sortOrder: patch.sortOrder !== undefined ? patch.sortOrder : cur.sortOrder,
      };
      data.accounts[idx] = updated;
      writeLocalDb(data);
      return updated;
    }

    await ensureNeonSchema();
    const existing = await this.getAccountById(id);
    if (!existing) return null;
    const updated: Account = {
      ...existing,
      name: patch.name !== undefined ? patch.name.trim() : existing.name,
      type: patch.type !== undefined ? patch.type : existing.type,
      color: patch.color !== undefined ? patch.color : existing.color,
      fileCode:
        patch.fileCode !== undefined ? patch.fileCode.trim().toUpperCase() : existing.fileCode,
      sortOrder: patch.sortOrder !== undefined ? patch.sortOrder : existing.sortOrder,
    };
    const sql = getNeonSql();
    await sql`
      UPDATE accounts
      SET name = ${updated.name},
          type = ${updated.type},
          color = ${updated.color},
          file_code = ${updated.fileCode},
          sort_order = ${updated.sortOrder}
      WHERE id = ${id}
    `;
    return updated;
  },

  async deleteAccount(id: string): Promise<boolean> {
    if (!isNeonEnabled()) {
      const data = readLocalDb();
      const before = data.accounts.length;
      data.accounts = data.accounts.filter((a) => a.id !== id);
      if (data.accounts.length === before) return false;
      data.batches = data.batches.filter((b) => b.accountId !== id);
      data.transactions = data.transactions.filter((t) => t.accountId !== id);
      writeLocalDb(data);
      return true;
    }

    await ensureNeonSchema();
    const sql = getNeonSql();
    const deleted = await sql`DELETE FROM accounts WHERE id = ${id} RETURNING id`;
    return deleted.length > 0;
  },

  async getAllTransactionsAsc(accountId: string): Promise<Transaction[]> {
    if (!isNeonEnabled()) {
      return readLocalDb()
        .transactions.filter((t) => t.accountId === accountId)
        .sort((a, b) => a.seq - b.seq);
    }

    await ensureNeonSchema();
    const sql = getNeonSql();
    const rows = await sql`
      SELECT id, account_id, batch_id, seq, tx_date, oficina, doc_number,
             description, debito_cents, credito_cents, saldo_cents, note, created_at
      FROM transactions
      WHERE account_id = ${accountId}
      ORDER BY seq ASC
    `;
    return rows.map((r) => ({
      id: String(r.id),
      accountId: String(r.account_id),
      batchId: String(r.batch_id),
      seq: Number(r.seq),
      txDate: String(r.tx_date),
      oficina: String(r.oficina ?? ""),
      docNumber: String(r.doc_number ?? ""),
      description: String(r.description),
      debitoCents: Number(r.debito_cents),
      creditoCents: Number(r.credito_cents),
      saldoCents: Number(r.saldo_cents),
      note: String(r.note ?? ""),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  },

  async queryTransactions(
    accountId: string,
    opts: TransactionQueryOptions
  ): Promise<{ transactions: Transaction[]; availableMonths: string[]; totalCount: number }> {
    const allAsc = await this.getAllTransactionsAsc(accountId);
    const { transactions, availableMonths } = filterAndSortTransactions(allAsc, opts);
    return { transactions, availableMonths, totalCount: allAsc.length };
  },

  async updateTransactionNote(txId: string, note: string): Promise<Transaction | null> {
    const cleanNote = note.trim().slice(0, 300);

    if (!isNeonEnabled()) {
      const data = readLocalDb();
      const idx = data.transactions.findIndex((t) => t.id === txId);
      if (idx === -1) return null;
      data.transactions[idx] = { ...data.transactions[idx], note: cleanNote };
      writeLocalDb(data);
      return data.transactions[idx];
    }

    await ensureNeonSchema();
    const sql = getNeonSql();
    const rows = await sql`
      UPDATE transactions
      SET note = ${cleanNote}
      WHERE id = ${txId}
      RETURNING id, account_id, batch_id, seq, tx_date, oficina, doc_number,
                description, debito_cents, credito_cents, saldo_cents, note, created_at
    `;
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      id: String(r.id),
      accountId: String(r.account_id),
      batchId: String(r.batch_id),
      seq: Number(r.seq),
      txDate: String(r.tx_date),
      oficina: String(r.oficina ?? ""),
      docNumber: String(r.doc_number ?? ""),
      description: String(r.description),
      debitoCents: Number(r.debito_cents),
      creditoCents: Number(r.credito_cents),
      saldoCents: Number(r.saldo_cents),
      note: String(r.note ?? ""),
      createdAt: new Date(String(r.created_at)).toISOString(),
    };
  },

  async commitImportBatch(input: {
    accountId: string;
    fileName: string;
    newRowsAsc: ParsedExcelRow[];
    previousBalanceCents: number | null;
  }): Promise<ImportBatch> {
    if (input.newRowsAsc.length === 0) {
      throw new Error("No hay movimientos nuevos para guardar.");
    }

    const now = new Date().toISOString();
    const batchId = makeId("batch");
    const firstDate = input.newRowsAsc[0].txDate;
    const lastDate = input.newRowsAsc[input.newRowsAsc.length - 1].txDate;
    const newBalanceCents = input.newRowsAsc[input.newRowsAsc.length - 1].saldoCents;

    const batch: ImportBatch = {
      id: batchId,
      accountId: input.accountId,
      fileName: input.fileName,
      rowCount: input.newRowsAsc.length,
      firstDate,
      lastDate,
      previousBalanceCents: input.previousBalanceCents,
      newBalanceCents,
      createdAt: now,
    };

    if (!isNeonEnabled()) {
      const data = readLocalDb();
      const maxSeq = data.transactions
        .filter((t) => t.accountId === input.accountId)
        .reduce((m, t) => Math.max(m, t.seq), 0);

      const txs: Transaction[] = input.newRowsAsc.map((row, i) => ({
        id: makeId("tx"),
        accountId: input.accountId,
        batchId,
        seq: maxSeq + i + 1,
        txDate: row.txDate,
        oficina: row.oficina,
        docNumber: row.docNumber,
        description: row.description,
        debitoCents: row.debitoCents,
        creditoCents: row.creditoCents,
        saldoCents: row.saldoCents,
        note: "",
        createdAt: now,
      }));

      data.batches.push(batch);
      data.transactions.push(...txs);
      writeLocalDb(data);
      return batch;
    }

    await ensureNeonSchema();
    const sql = getNeonSql();
    const seqRows = await sql`
      SELECT COALESCE(MAX(seq), 0)::int AS max_seq
      FROM transactions
      WHERE account_id = ${input.accountId}
    `;
    const maxSeq = Number(seqRows[0]?.max_seq ?? 0);

    const queries = [
      sql`
        INSERT INTO import_batches (
          id, account_id, file_name, row_count, first_date, last_date,
          previous_balance_cents, new_balance_cents, created_at
        )
        VALUES (
          ${batch.id}, ${batch.accountId}, ${batch.fileName}, ${batch.rowCount},
          ${batch.firstDate}, ${batch.lastDate}, ${batch.previousBalanceCents},
          ${batch.newBalanceCents}, ${batch.createdAt}
        )
      `,
      ...input.newRowsAsc.map((row, i) => {
        const txId = makeId("tx");
        const seq = maxSeq + i + 1;
        return sql`
          INSERT INTO transactions (
            id, account_id, batch_id, seq, tx_date, oficina, doc_number,
            description, debito_cents, credito_cents, saldo_cents, note, created_at
          )
          VALUES (
            ${txId}, ${input.accountId}, ${batchId}, ${seq}, ${row.txDate},
            ${row.oficina}, ${row.docNumber}, ${row.description},
            ${row.debitoCents}, ${row.creditoCents}, ${row.saldoCents}, '', ${now}
          )
        `;
      }),
    ];

    await sql.transaction(queries);
    return batch;
  },

  async listBatches(accountId?: string): Promise<ImportBatch[]> {
    if (!isNeonEnabled()) {
      return readLocalDb()
        .batches.filter((b) => (!accountId ? true : b.accountId === accountId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    await ensureNeonSchema();
    const sql = getNeonSql();
    const rows = accountId
      ? await sql`
          SELECT id, account_id, file_name, row_count, first_date, last_date,
                 previous_balance_cents, new_balance_cents, created_at
          FROM import_batches
          WHERE account_id = ${accountId}
          ORDER BY created_at DESC
          LIMIT 50
        `
      : await sql`
          SELECT id, account_id, file_name, row_count, first_date, last_date,
                 previous_balance_cents, new_balance_cents, created_at
          FROM import_batches
          ORDER BY created_at DESC
          LIMIT 50
        `;

    return rows.map((r) => ({
      id: String(r.id),
      accountId: String(r.account_id),
      fileName: String(r.file_name),
      rowCount: Number(r.row_count),
      firstDate: r.first_date ? String(r.first_date) : null,
      lastDate: r.last_date ? String(r.last_date) : null,
      previousBalanceCents:
        r.previous_balance_cents !== null ? Number(r.previous_balance_cents) : null,
      newBalanceCents: r.new_balance_cents !== null ? Number(r.new_balance_cents) : null,
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  },

  async undoLastBatch(accountId: string, force = false): Promise<UndoResult> {
    const batches = await this.listBatches(accountId);
    const lastBatch = batches[0];
    if (!lastBatch) {
      return { undone: false, message: "Esta cuenta no tiene cargas para deshacer." };
    }

    if (!isNeonEnabled()) {
      const data = readLocalDb();
      const batchTxs = data.transactions.filter((t) => t.batchId === lastBatch.id);
      const notesCount = batchTxs.filter((t) => t.note.trim().length > 0).length;
      if (notesCount > 0 && !force) {
        return {
          undone: false,
          requiresConfirmation: true,
          notesCount,
          batch: lastBatch,
          message: `La última carga tiene ${notesCount} nota(s) escrita(s). ¿Seguro que deseas deshacerla y borrar esas notas?`,
        };
      }
      data.transactions = data.transactions.filter((t) => t.batchId !== lastBatch.id);
      data.batches = data.batches.filter((b) => b.id !== lastBatch.id);
      writeLocalDb(data);
      return {
        undone: true,
        batch: lastBatch,
        message: `Se deshizo la carga "${lastBatch.fileName}" (${lastBatch.rowCount} movimientos eliminados).`,
      };
    }

    await ensureNeonSchema();
    const sql = getNeonSql();
    const notesRes = await sql`
      SELECT COUNT(*)::int AS cnt
      FROM transactions
      WHERE batch_id = ${lastBatch.id} AND LENGTH(TRIM(note)) > 0
    `;
    const notesCount = Number(notesRes[0]?.cnt ?? 0);
    if (notesCount > 0 && !force) {
      return {
        undone: false,
        requiresConfirmation: true,
        notesCount,
        batch: lastBatch,
        message: `La última carga tiene ${notesCount} nota(s) escrita(s). ¿Seguro que deseas deshacerla y borrar esas notas?`,
      };
    }

    await sql`DELETE FROM import_batches WHERE id = ${lastBatch.id}`;
    return {
      undone: true,
      batch: lastBatch,
      message: `Se deshizo la carga "${lastBatch.fileName}" (${lastBatch.rowCount} movimientos eliminados).`,
    };
  },

  async exportBackup(): Promise<BackupPayload> {
    const accounts = await this.listAccounts();
    if (!isNeonEnabled()) {
      const data = readLocalDb();
      return {
        exportedAt: new Date().toISOString(),
        version: 1,
        accounts,
        batches: data.batches,
        transactions: data.transactions,
      };
    }

    await ensureNeonSchema();
    const sql = getNeonSql();
    const batches = await this.listBatches();
    const txRows = await sql`
      SELECT id, account_id, batch_id, seq, tx_date, oficina, doc_number,
             description, debito_cents, credito_cents, saldo_cents, note, created_at
      FROM transactions
      ORDER BY account_id ASC, seq ASC
    `;
    const transactions: Transaction[] = txRows.map((r) => ({
      id: String(r.id),
      accountId: String(r.account_id),
      batchId: String(r.batch_id),
      seq: Number(r.seq),
      txDate: String(r.tx_date),
      oficina: String(r.oficina ?? ""),
      docNumber: String(r.doc_number ?? ""),
      description: String(r.description),
      debitoCents: Number(r.debito_cents),
      creditoCents: Number(r.credito_cents),
      saldoCents: Number(r.saldo_cents),
      note: String(r.note ?? ""),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));

    return {
      exportedAt: new Date().toISOString(),
      version: 1,
      accounts,
      batches,
      transactions,
    };
  },
};
