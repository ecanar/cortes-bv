import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { parseBankExcelBuffer } from "../src/lib/excel-parser.ts";
import { computeMergePreview, detectAccountByFileName } from "../src/lib/merge-engine.ts";
import { formatAmount } from "../src/lib/format.ts";
import type { Account, Transaction } from "../src/types/index.ts";

function makeXlsxBuffer(rows: unknown[][], sheetName = "movimientos"): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

const RAW_BANK_ROWS: unknown[][] = [
  ["FECHA", "OFICINA", "NUMERO DE DOCUMENTO", "DESCRIPCION", "DEBITO", "CREDITO", "SALDO\r"],
  ["24/12/2026", "AG. NORTE", "1852320", "18003531-DINERS CLUB DEL-N2-50697476290", 0.0, 39.63, "106.44\r"],
  ["24/12/2026", "AG. NORTE", "1811855", "18003531-DINERS CLUB DEL-N2-30377469579", 0.0, 24.74, "66.81\r"],
  ["23/12/2026", "AG. NORTE", "1699732", "17992773-DINERS CLUB DEL-N2-53887458540", 0.0, 13.47, "42.07\r"],
  ["23/12/2026", "AG. NORTE", "1640137", "17992773-DINERS CLUB DEL-N2-31397450913", 0.0, 10.32, "28.60\r"],
  ["22/12/2026", "AG. NORTE", "10143741", "17982707-DINERS CLUB DEL-N2-45837428256", 0.0, 17.67, "18.28\r"],
  ["21/12/2026", "BANCA WEB", "219846381", "TRANSFERENCIA DIRECTA", 225.0, 0.0, "0.61\r"],
  ["18/12/2026", "AG. NORTE", "1866101", "17957039-DINERS CLUB DEL-N2-26487391373", 0.0, 56.1, "225.61\r"],
  ["18/12/2026", "AG. NORTE", "1857084", "17957039-DINERS CLUB DEL-N2-45147397041", 0.0, 124.3, "169.51\r"],
];

test("parseBankExcelBuffer: lee archivo crudo del banco (descendente, SALDO con \\r, fechas repetidas)", () => {
  const buf = makeXlsxBuffer(RAW_BANK_ROWS);
  const res = parseBankExcelBuffer(buf);

  assert.equal(res.sheetName, "movimientos");
  assert.equal(res.detectedOrder, "desc");
  assert.equal(res.warnings.length, 0);
  assert.equal(res.rows.length, 8);

  // Debe quedar en orden cronológico exacto (18/12 169.51 -> ... -> 24/12 106.44)
  assert.equal(res.rows[0].txDate, "2026-12-18");
  assert.equal(res.rows[0].saldoCents, 16951);
  assert.equal(res.rows[1].txDate, "2026-12-18");
  assert.equal(res.rows[1].saldoCents, 22561);
  assert.equal(res.rows[2].debitoCents, 22500);
  assert.equal(res.rows[2].saldoCents, 61);
  assert.equal(res.rows[7].txDate, "2026-12-24");
  assert.equal(res.rows[7].saldoCents, 10644);
});

test("parseBankExcelBuffer: soporta Excel histórico editado (ascendente, columna Index y celdas vacías en vez de 0.0)", () => {
  const editedRows: unknown[][] = [
    ["Index", "FECHA", "OFICINA", "NUMERO DE DOCUMENTO", "DESCRIPCION", "DEBITO", "CREDITO", "SALDO"],
    [1, "04/11/2026", "BANCA MÓVIL", "136990874", "TRANSFERENCIA", 460.0, "", 2.35],
    [2, "04/11/2026", "AG. NORTE", "250075982", "DINERS 1", "", 17.7, 20.05],
    [3, "04/11/2026", "AG. NORTE", "250174213", "DINERS 2", "", 12.12, 32.17],
    [4, "06/11/2026", "AG. NORTE", "1393918", "DINERS 3", "", 65.95, 98.12],
    [5, "06/11/2026", "AG. NORTE", "1427609", "DINERS 4", "", 97.78, 195.9],
  ];

  const buf = makeXlsxBuffer(editedRows, "Sheet1");
  const res = parseBankExcelBuffer(buf);

  assert.equal(res.detectedOrder, "asc");
  assert.equal(res.warnings.length, 0);
  assert.equal(res.rows.length, 5);
  assert.equal(res.rows[0].creditoCents, 0);
  assert.equal(res.rows[0].debitoCents, 46000);
  assert.equal(res.rows[4].saldoCents, 19590);
});

test("computeMergePreview: acoplamiento exacto con filas solapadas, sin solapamiento, duplicado y hueco", () => {
  const parsed = parseBankExcelBuffer(makeXlsxBuffer(RAW_BANK_ROWS));
  const allRows = parsed.rows; // 8 filas cronológicas (índices 0..7)

  // Simulamos que ya se guardaron las primeras 5 filas (0..4)
  const existing: Transaction[] = allRows.slice(0, 5).map((r, i) => ({
    ...r,
    id: `tx-${i + 1}`,
    accountId: "acc-a1",
    batchId: "batch-1",
    seq: i + 1,
    note: i === 2 ? "Pago importante" : "",
    createdAt: "2026-12-22T10:00:00Z",
  }));

  // Caso A: Nuevo corte trae filas 2..7 (3 repetidas + 3 nuevas)
  const overlapPreview = computeMergePreview(existing, allRows.slice(2));
  assert.equal(overlapPreview.status, "ready");
  assert.equal(overlapPreview.balanceChainVerified, true);
  assert.equal(overlapPreview.anchorMatchedRows, 3);
  assert.equal(overlapPreview.skippedExistingCount, 3);
  assert.equal(overlapPreview.newRows.length, 3);
  assert.equal(overlapPreview.newRows[0].saldoCents, 4207);
  assert.equal(overlapPreview.newBalanceCents, 10644);

  // Caso B: Nuevo corte trae exactamente las 3 nuevas SIN repetir ninguna (5..7)
  const consecutivePreview = computeMergePreview(existing, allRows.slice(5));
  assert.equal(consecutivePreview.status, "ready");
  assert.equal(consecutivePreview.balanceChainVerified, true);
  assert.equal(consecutivePreview.newRows.length, 3);

  // Caso C: Subir otra vez el mismo archivo ya cargado (0..4)
  const duplicatePreview = computeMergePreview(existing, allRows.slice(0, 5));
  assert.equal(duplicatePreview.status, "up_to_date");
  assert.equal(duplicatePreview.newRows.length, 0);

  // Caso D: Subir un archivo de otra cuenta o con días faltantes
  const wrongAccountRow = [
    {
      txDate: "2026-12-24",
      oficina: "AG. NORTE",
      docNumber: "999999",
      description: "OTRA CUENTA",
      debitoCents: 0,
      creditoCents: 5000,
      saldoCents: 999900,
    },
  ];
  const gapPreview = computeMergePreview(existing, wrongAccountRow);
  assert.equal(gapPreview.status, "gap_warning");
  assert.equal(gapPreview.balanceChainVerified, false);
  assert.ok(gapPreview.warnings.length > 0);
});

test("detectAccountByFileName: detecta A33 en distintas variantes de nombre", () => {
  const accounts: Account[] = [
    { id: "1", name: "Ahorro 33", type: "ahorro", color: "#1D4ED8", fileCode: "A33", sortOrder: 1, createdAt: "" },
    { id: "2", name: "Corriente 01", type: "corriente", color: "#7E22CE", fileCode: "C01", sortOrder: 2, createdAt: "" },
  ];

  assert.equal(detectAccountByFileName("movimientos_A33.xlsx", accounts)?.id, "1");
  assert.equal(detectAccountByFileName("a33 diciembre.xlsx", accounts)?.id, "1");
  assert.equal(detectAccountByFileName("corteA33.xlsx", accounts)?.id, "1");
  assert.equal(detectAccountByFileName("C01_semana3.xlsx", accounts)?.id, "2");
  assert.equal(detectAccountByFileName("desconocido.xlsx", accounts), null);
});

test("formatAmount: sin símbolo de moneda y celda vacía cuando es 0", () => {
  assert.equal(formatAmount(0, true), "");
  assert.equal(formatAmount(0, false), "0.00");
  assert.equal(formatAmount(19590, true), "195.90");
  assert.equal(formatAmount(123456, false), "1,234.56");
});
