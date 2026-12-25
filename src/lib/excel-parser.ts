import * as XLSX from "xlsx";
import type { ParsedExcelRow, ParseExcelResult } from "../types/index.ts";

function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
}

function cleanText(value: unknown): string {
  return String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim();
}

/**
 * Parsea celdas de dinero a centavos enteros exactos.
 * Soporta vacíos / null / 0.0 / "195.90\r" / "1,234.56" / "1.234,56".
 */
export function parseMoneyToCents(value: unknown): number | null {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return Math.round(value * 100);
  }
  const raw = String(value)
    .replace(/[\r\n\s$€]/g, "")
    .trim();
  if (raw === "" || raw === "-") return 0;

  let normalized = raw;
  const hasComma = normalized.includes(",");
  const hasDot = normalized.includes(".");

  if (hasComma && hasDot) {
    // Determinar cuál es el separador decimal según el último que aparece
    if (normalized.lastIndexOf(",") > normalized.lastIndexOf(".")) {
      // Formato europeo: 1.234,56
      normalized = normalized.replace(/\./g, "").replace(",", ".");
    } else {
      // Formato US/LatAm: 1,234.56
      normalized = normalized.replace(/,/g, "");
    }
  } else if (hasComma) {
    // Si tiene exactamente 1 o 2 dígitos tras la coma, es decimal (ej. "97,78")
    const parts = normalized.split(",");
    if (parts.length === 2 && parts[1].length <= 2) {
      normalized = normalized.replace(",", ".");
    } else {
      normalized = normalized.replace(/,/g, "");
    }
  }

  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 100);
}

/**
 * Parsea fechas de banco:
 * - "DD/MM/YYYY" (ej. "24/12/2026")
 * - "DD-MM-YYYY"
 * - "YYYY-MM-DD"
 * - Número serial de Excel (ej. 46380)
 */
export function parseDateToIso(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;

  if (typeof value === "number" && Number.isFinite(value) && value > 20000 && value < 90000) {
    // Excel epoch: 1899-12-30 UTC
    const utcMs = Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000;
    const d = new Date(utcMs);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const yyyy = value.getUTCFullYear();
    const mm = String(value.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(value.getUTCDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  const str = cleanText(value);
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const dd = Number(dmy[1]);
    const mm = Number(dmy[2]);
    const yyyy = Number(dmy[3]);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const ymd = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymd) {
    const yyyy = Number(ymd[1]);
    const mm = Number(ymd[2]);
    const dd = Number(ymd[3]);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    }
  }

  return null;
}

interface ColumnMap {
  fecha: number;
  oficina: number;
  docNumber: number;
  descripcion: number;
  debito: number;
  credito: number;
  saldo: number;
}

function findHeaderRow(matrix: unknown[][]): { headerRowIndex: number; cols: ColumnMap } | null {
  const maxScan = Math.min(matrix.length, 25);
  for (let r = 0; r < maxScan; r++) {
    const row = matrix[r];
    if (!Array.isArray(row)) continue;
    const normalized = row.map(normalizeHeader);

    const findCol = (candidates: string[]) =>
      normalized.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

    const fecha = findCol(["FECHA"]);
    const descripcion = findCol(["DESCRIPCION", "CONCEPTO", "DETALLE"]);
    const debito = findCol(["DEBITO", "RETIRO"]);
    const credito = findCol(["CREDITO", "DEPOSITO"]);
    const saldo = findCol(["SALDO"]);

    if (fecha !== -1 && descripcion !== -1 && debito !== -1 && credito !== -1 && saldo !== -1) {
      const oficina = findCol(["OFICINA", "AGENCIA", "SUCURSAL"]);
      const docNumber = findCol([
        "NUMERO DE DOCUMENTO",
        "NRO DOCUMENTO",
        "NO DOCUMENTO",
        "DOCUMENTO",
        "REFERENCIA",
        "COMPROBANTE",
      ]);
      return {
        headerRowIndex: r,
        cols: { fecha, oficina, docNumber, descripcion, debito, credito, saldo },
      };
    }
  }
  return null;
}

export function parseBankExcelBuffer(buffer: Buffer | Uint8Array): ParseExcelResult {
  const workbook = XLSX.read(buffer, { type: "buffer", raw: true, cellDates: false });
  if (!workbook.SheetNames.length) {
    throw new Error("El archivo Excel no contiene ninguna hoja.");
  }

  const preferredSheet =
    workbook.SheetNames.find((s) => normalizeHeader(s) === "MOVIMIENTOS") ??
    workbook.SheetNames[0];
  const sheet = workbook.Sheets[preferredSheet];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    blankrows: false,
  });

  const headerInfo = findHeaderRow(matrix);
  if (!headerInfo) {
    throw new Error(
      "No se encontraron las columnas esperadas (FECHA, DESCRIPCION, DEBITO, CREDITO, SALDO) en el archivo."
    );
  }

  const { headerRowIndex, cols } = headerInfo;
  const rawRows: ParsedExcelRow[] = [];
  const warnings: string[] = [];

  for (let r = headerRowIndex + 1; r < matrix.length; r++) {
    const row = matrix[r];
    if (!Array.isArray(row)) continue;

    const txDate = parseDateToIso(row[cols.fecha]);
    if (!txDate) {
      // Ignorar filas vacías o totales al final
      const nonEmpty = row.some((c) => cleanText(c) !== "");
      if (nonEmpty) {
        warnings.push(`Se omitió la fila ${r + 1} porque no tiene una fecha válida.`);
      }
      continue;
    }

    const debitoCents = parseMoneyToCents(row[cols.debito]);
    const creditoCents = parseMoneyToCents(row[cols.credito]);
    const saldoCents = parseMoneyToCents(row[cols.saldo]);

    if (debitoCents === null || creditoCents === null || saldoCents === null) {
      throw new Error(`Monto o saldo inválido en la fila ${r + 1}.`);
    }

    const rawDoc = cols.docNumber !== -1 ? row[cols.docNumber] : "";
    const docNumber =
      typeof rawDoc === "number" ? String(Math.trunc(rawDoc)) : cleanText(rawDoc);

    rawRows.push({
      txDate,
      oficina: cols.oficina !== -1 ? cleanText(row[cols.oficina]) : "",
      docNumber,
      description: cleanText(row[cols.descripcion]),
      debitoCents: Math.abs(debitoCents),
      creditoCents: Math.abs(creditoCents),
      saldoCents,
    });
  }

  if (rawRows.length === 0) {
    throw new Error("El archivo no contiene filas de movimientos válidas.");
  }

  if (rawRows.length === 1) {
    return {
      sheetName: preferredSheet,
      detectedOrder: "single",
      rows: rawRows,
      warnings,
    };
  }

  // Detectar automáticamente si el archivo viene de más reciente a más antiguo (desc)
  // o de más antiguo a más reciente (asc) mediante continuidad matemática del saldo.
  let descScore = 0;
  let ascScore = 0;

  for (let i = 0; i < rawRows.length - 1; i++) {
    const a = rawRows[i];
    const b = rawRows[i + 1];

    // Si es descendente (a es más reciente que b): a.saldo = b.saldo + a.credito - a.debito
    if (Math.abs(b.saldoCents + a.creditoCents - a.debitoCents - a.saldoCents) <= 1) {
      descScore++;
    }
    // Si es ascendente (b es más reciente que a): b.saldo = a.saldo + b.credito - b.debito
    if (Math.abs(a.saldoCents + b.creditoCents - b.debitoCents - b.saldoCents) <= 1) {
      ascScore++;
    }
  }

  let detectedOrder: "desc" | "asc";
  if (descScore > ascScore) {
    detectedOrder = "desc";
  } else if (ascScore > descScore) {
    detectedOrder = "asc";
  } else {
    // Desempate por fechas extremas
    detectedOrder = rawRows[0].txDate > rawRows[rawRows.length - 1].txDate ? "desc" : "asc";
  }

  const chronologicalRows = detectedOrder === "desc" ? [...rawRows].reverse() : rawRows;

  // Verificar continuidad interna de saldos en orden cronológico
  let brokenLinks = 0;
  for (let i = 1; i < chronologicalRows.length; i++) {
    const prev = chronologicalRows[i - 1];
    const curr = chronologicalRows[i];
    const expected = prev.saldoCents + curr.creditoCents - curr.debitoCents;
    if (Math.abs(expected - curr.saldoCents) > 1) {
      brokenLinks++;
    }
  }
  if (brokenLinks > 0) {
    warnings.push(
      `Se detectaron ${brokenLinks} salto(s) internos de saldo dentro del archivo. Revisa la vista previa antes de confirmar.`
    );
  }

  return {
    sheetName: preferredSheet,
    detectedOrder,
    rows: chronologicalRows,
    warnings,
  };
}
