import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseBankExcelBuffer } from "@/lib/excel-parser";
import { computeMergePreview, detectAccountByFileName } from "@/lib/merge-engine";

export async function POST(req: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Requiere sesión de administrador" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const overrideAccountId = formData.get("accountId");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "Debes adjuntar un archivo .xlsx." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const parsed = parseBankExcelBuffer(buffer);

    const accounts = await db.listAccounts();
    const targetAccount =
      (typeof overrideAccountId === "string" && overrideAccountId
        ? accounts.find((a) => a.id === overrideAccountId) ?? null
        : null) ?? detectAccountByFileName(file.name, accounts);

    if (!targetAccount) {
      return NextResponse.json({
        fileName: file.name,
        detectedAccount: null,
        parsedSummary: {
          sheetName: parsed.sheetName,
          detectedOrder: parsed.detectedOrder,
          totalRows: parsed.rows.length,
          firstDate: parsed.rows[0]?.txDate ?? null,
          lastDate: parsed.rows[parsed.rows.length - 1]?.txDate ?? null,
          finalBalanceCents: parsed.rows[parsed.rows.length - 1]?.saldoCents ?? null,
          warnings: parsed.warnings,
        },
        preview: null,
        needsAccountSelection: true,
      });
    }

    const existingAsc = await db.getAllTransactionsAsc(targetAccount.id);
    const preview = computeMergePreview(existingAsc, parsed.rows, parsed.warnings);

    return NextResponse.json({
      fileName: file.name,
      detectedAccount: targetAccount,
      parsedSummary: {
        sheetName: parsed.sheetName,
        detectedOrder: parsed.detectedOrder,
        totalRows: parsed.rows.length,
        firstDate: parsed.rows[0]?.txDate ?? null,
        lastDate: parsed.rows[parsed.rows.length - 1]?.txDate ?? null,
        finalBalanceCents: parsed.rows[parsed.rows.length - 1]?.saldoCents ?? null,
        warnings: parsed.warnings,
      },
      preview,
      needsAccountSelection: false,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "No se pudo leer el archivo Excel." },
      { status: 400 }
    );
  }
}
