import type { Account, MergePreview, ParsedExcelRow, Transaction } from "../types/index.ts";
import { formatAmount } from "./format.ts";

interface ComparableRow {
  txDate: string;
  docNumber: string;
  description: string;
  debitoCents: number;
  creditoCents: number;
  saldoCents: number;
}

function normStr(s: string): string {
  return s.replace(/\s+/g, " ").trim().toUpperCase();
}

export function rowsMatch(a: ComparableRow, b: ComparableRow): boolean {
  if (
    a.txDate !== b.txDate ||
    a.debitoCents !== b.debitoCents ||
    a.creditoCents !== b.creditoCents ||
    a.saldoCents !== b.saldoCents
  ) {
    return false;
  }

  const docA = normStr(a.docNumber);
  const docB = normStr(b.docNumber);
  if (docA && docB) {
    return docA === docB;
  }

  return normStr(a.description) === normStr(b.description);
}

/**
 * Detecta a qué cuenta pertenece un archivo usando el código configurado en cada cuenta (ej. "A33").
 * Se priorizan códigos más largos primero para evitar colisiones parciales.
 */
export function detectAccountByFileName(fileName: string, accounts: Account[]): Account | null {
  const cleanName = fileName
    .replace(/\.[^.]+$/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();

  const sorted = [...accounts]
    .filter((a) => a.fileCode.trim().length > 0)
    .sort((a, b) => b.fileCode.trim().length - a.fileCode.trim().length);

  for (const account of sorted) {
    const code = account.fileCode
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toUpperCase();
    if (!code) continue;

    // Coincidencia como token delimitado (inicio/fin o separado por _, -, espacio, paréntesis) o subcadena
    const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const tokenRegex = new RegExp(`(^|[^A-Z0-9])${escaped}([^A-Z0-9]|$)`);
    if (tokenRegex.test(cleanName)) {
      return account;
    }
  }

  // Fallback por inclusión directa si el usuario pegó el código sin separador (ej. "movimientosA33.xlsx")
  for (const account of sorted) {
    const code = account.fileCode
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toUpperCase();
    if (code && cleanName.includes(code)) {
      return account;
    }
  }

  return null;
}

/**
 * Calcula el acoplamiento seguro entre el historial guardado de la cuenta (`existingAsc`, ordenado seq ASC)
 * y las filas cronológicas del nuevo Excel (`incomingAsc`, ordenado más antiguo -> más reciente).
 */
export function computeMergePreview(
  existingAsc: Transaction[],
  incomingAsc: ParsedExcelRow[],
  parserWarnings: string[] = []
): MergePreview {
  const warnings = [...parserWarnings];

  if (incomingAsc.length === 0) {
    return {
      status: "error",
      message: "El archivo no contiene movimientos válidos.",
      warnings,
      totalRowsInFile: 0,
      skippedExistingCount: 0,
      newRows: [],
      previousBalanceCents: existingAsc.length ? existingAsc[existingAsc.length - 1].saldoCents : null,
      newBalanceCents: existingAsc.length ? existingAsc[existingAsc.length - 1].saldoCents : null,
      firstNewDate: null,
      lastNewDate: null,
      anchorMatchedRows: 0,
      balanceChainVerified: false,
    };
  }

  // Caso 1: Primera carga (cuenta sin movimientos aún)
  if (existingAsc.length === 0) {
    const lastIncoming = incomingAsc[incomingAsc.length - 1];
    return {
      status: "initial",
      message: `Carga inicial lista: se guardarán ${incomingAsc.length} movimiento(s).`,
      warnings,
      totalRowsInFile: incomingAsc.length,
      skippedExistingCount: 0,
      newRows: incomingAsc,
      previousBalanceCents: null,
      newBalanceCents: lastIncoming.saldoCents,
      firstNewDate: incomingAsc[0].txDate,
      lastNewDate: lastIncoming.txDate,
      anchorMatchedRows: 0,
      balanceChainVerified: parserWarnings.length === 0,
    };
  }

  const lastExisting = existingAsc[existingAsc.length - 1];

  // Caso 2: Buscar anclaje de bloque desde las últimas K filas existentes (K = 5..1)
  const maxBlock = Math.min(5, existingAsc.length, incomingAsc.length);
  let anchorEndIdx = -1;
  let anchorSize = 0;

  for (let blockSize = maxBlock; blockSize >= 1; blockSize--) {
    const tailExisting = existingAsc.slice(existingAsc.length - blockSize);
    // Buscar desde el final hacia atrás para anclar lo más reciente posible
    for (let end = incomingAsc.length - 1; end >= blockSize - 1; end--) {
      let allMatch = true;
      for (let j = 0; j < blockSize; j++) {
        if (!rowsMatch(tailExisting[j], incomingAsc[end - blockSize + 1 + j])) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        anchorEndIdx = end;
        anchorSize = blockSize;
        break;
      }
    }
    if (anchorEndIdx !== -1) break;
  }

  if (anchorEndIdx !== -1) {
    const newRows = incomingAsc.slice(anchorEndIdx + 1);
    const skippedExistingCount = anchorEndIdx + 1;

    if (newRows.length === 0) {
      return {
        status: "up_to_date",
        message: "Esta cuenta ya está al día: no hay movimientos nuevos en este archivo.",
        warnings,
        totalRowsInFile: incomingAsc.length,
        skippedExistingCount,
        newRows: [],
        previousBalanceCents: lastExisting.saldoCents,
        newBalanceCents: lastExisting.saldoCents,
        firstNewDate: null,
        lastNewDate: null,
        anchorMatchedRows: anchorSize,
        balanceChainVerified: true,
      };
    }

    // Validar continuidad matemática en el punto de unión
    const firstNew = newRows[0];
    const expectedFirstSaldo = lastExisting.saldoCents + firstNew.creditoCents - firstNew.debitoCents;
    const seamOk = Math.abs(expectedFirstSaldo - firstNew.saldoCents) <= 1;

    if (!seamOk) {
      warnings.push(
        `El saldo del primer movimiento nuevo (${formatAmount(firstNew.saldoCents)}) no coincide con el cálculo esperado (${formatAmount(expectedFirstSaldo)}).`
      );
    }

    const lastNew = newRows[newRows.length - 1];
    return {
      status: seamOk ? "ready" : "gap_warning",
      message: seamOk
        ? `Acoplamiento exacto: ${newRows.length} movimiento(s) nuevo(s) listo(s) para agregar.`
        : `Se encontraron ${newRows.length} movimiento(s) nuevo(s), pero hay una diferencia en el saldo de unión.`,
      warnings,
      totalRowsInFile: incomingAsc.length,
      skippedExistingCount,
      newRows,
      previousBalanceCents: lastExisting.saldoCents,
      newBalanceCents: lastNew.saldoCents,
      firstNewDate: firstNew.txDate,
      lastNewDate: lastNew.txDate,
      anchorMatchedRows: anchorSize,
      balanceChainVerified: seamOk,
    };
  }

  // Caso 3: No hubo filas repetidas con el último corte.
  // 3a) Verificar si el archivo completo ya fue cargado anteriormente (archivo viejo repetido)
  const allAlreadyExist = incomingAsc.every((inc) =>
    existingAsc.some((ex) => rowsMatch(ex, inc))
  );
  if (allAlreadyExist) {
    return {
      status: "up_to_date",
      message: "Todos los movimientos de este archivo ya estaban guardados anteriormente.",
      warnings,
      totalRowsInFile: incomingAsc.length,
      skippedExistingCount: incomingAsc.length,
      newRows: [],
      previousBalanceCents: lastExisting.saldoCents,
      newBalanceCents: lastExisting.saldoCents,
      firstNewDate: null,
      lastNewDate: null,
      anchorMatchedRows: 0,
      balanceChainVerified: true,
    };
  }

  // 3b) Verificar si el archivo continúa exactamente al centavo justo después del último saldo guardado
  const firstIncoming = incomingAsc[0];
  const expectedFirstSaldo =
    lastExisting.saldoCents + firstIncoming.creditoCents - firstIncoming.debitoCents;
  const consecutiveChainOk =
    firstIncoming.txDate >= lastExisting.txDate &&
    Math.abs(expectedFirstSaldo - firstIncoming.saldoCents) <= 1;

  if (consecutiveChainOk) {
    const lastNew = incomingAsc[incomingAsc.length - 1];
    return {
      status: "ready",
      message: `Continuación exacta sin filas repetidas (saldo encadena al centavo): ${incomingAsc.length} movimiento(s) nuevo(s).`,
      warnings,
      totalRowsInFile: incomingAsc.length,
      skippedExistingCount: 0,
      newRows: incomingAsc,
      previousBalanceCents: lastExisting.saldoCents,
      newBalanceCents: lastNew.saldoCents,
      firstNewDate: firstIncoming.txDate,
      lastNewDate: lastNew.txDate,
      anchorMatchedRows: 0,
      balanceChainVerified: true,
    };
  }

  // 3c) Hueco entre cortes o archivo de otra cuenta
  // Filtrar filas que ya existieran para evitar duplicados si el admin decide forzar
  const filteredNew = incomingAsc.filter(
    (inc) => !existingAsc.some((ex) => rowsMatch(ex, inc))
  );

  if (filteredNew.length === 0) {
    return {
      status: "up_to_date",
      message: "No hay movimientos nuevos para agregar.",
      warnings,
      totalRowsInFile: incomingAsc.length,
      skippedExistingCount: incomingAsc.length,
      newRows: [],
      previousBalanceCents: lastExisting.saldoCents,
      newBalanceCents: lastExisting.saldoCents,
      firstNewDate: null,
      lastNewDate: null,
      anchorMatchedRows: 0,
      balanceChainVerified: true,
    };
  }

  const impliedOpeningBalance =
    filteredNew[0].saldoCents - filteredNew[0].creditoCents + filteredNew[0].debitoCents;

  warnings.push(
    `El último saldo guardado es ${formatAmount(lastExisting.saldoCents)} (${lastExisting.txDate}), pero este archivo arranca desde un saldo previo de ${formatAmount(impliedOpeningBalance)}. Podrían faltar días intermedios o el archivo podría ser de otra cuenta.`
  );

  return {
    status: "gap_warning",
    message: `Atención: no coincide con el último saldo guardado (${formatAmount(lastExisting.saldoCents)}). Verifica que sea la cuenta correcta antes de confirmar.`,
    warnings,
    totalRowsInFile: incomingAsc.length,
    skippedExistingCount: incomingAsc.length - filteredNew.length,
    newRows: filteredNew,
    previousBalanceCents: lastExisting.saldoCents,
    newBalanceCents: filteredNew[filteredNew.length - 1].saldoCents,
    firstNewDate: filteredNew[0].txDate,
    lastNewDate: filteredNew[filteredNew.length - 1].txDate,
    anchorMatchedRows: 0,
    balanceChainVerified: false,
  };
}
