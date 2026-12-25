export type AccountType = "ahorro" | "corriente";

export interface Account {
  id: string;
  name: string; // Apodo, ej. "Ahorro Pensión"
  type: AccountType;
  color: string; // Hex color de alto contraste
  fileCode: string; // Código en el nombre del archivo, ej. "A33"
  sortOrder: number;
  createdAt: string;
}

export interface AccountSummary extends Account {
  latestBalanceCents: number | null;
  latestTxDate: string | null; // YYYY-MM-DD
  lastImportAt: string | null;
  transactionCount: number;
  lastBatch: ImportBatch | null;
}

export interface Transaction {
  id: string;
  accountId: string;
  batchId: string;
  seq: number; // Orden cronológico estricto ascendente (1, 2, 3...)
  txDate: string; // YYYY-MM-DD
  oficina: string;
  docNumber: string;
  description: string;
  debitoCents: number; // Entero en centavos (>= 0)
  creditoCents: number; // Entero en centavos (>= 0)
  saldoCents: number; // Entero en centavos (puede ser negativo en sobregiro)
  note: string;
  createdAt: string;
}

export interface ImportBatch {
  id: string;
  accountId: string;
  fileName: string;
  rowCount: number;
  firstDate: string | null; // YYYY-MM-DD
  lastDate: string | null; // YYYY-MM-DD
  previousBalanceCents: number | null;
  newBalanceCents: number | null;
  createdAt: string;
}

export interface ParsedExcelRow {
  txDate: string; // YYYY-MM-DD
  oficina: string;
  docNumber: string;
  description: string;
  debitoCents: number;
  creditoCents: number;
  saldoCents: number;
}

export interface ParseExcelResult {
  sheetName: string;
  detectedOrder: "desc" | "asc" | "single";
  rows: ParsedExcelRow[]; // Siempre normalizadas en orden cronológico ascendente (más antiguo -> más reciente)
  warnings: string[];
}

export type MergeStatus = "initial" | "ready" | "up_to_date" | "gap_warning" | "error";

export interface MergePreview {
  status: MergeStatus;
  message: string;
  warnings: string[];
  totalRowsInFile: number;
  skippedExistingCount: number;
  newRows: ParsedExcelRow[]; // En orden cronológico ascendente
  previousBalanceCents: number | null;
  newBalanceCents: number | null;
  firstNewDate: string | null;
  lastNewDate: string | null;
  anchorMatchedRows: number;
  balanceChainVerified: boolean;
}

export interface AppSettingsPublic {
  hasCustomPin: boolean;
  hasCustomAdminPassword: boolean;
  storageMode: "neon" | "local";
}

export interface SessionState {
  tabletUnlocked: boolean;
  adminUnlocked: boolean;
}
