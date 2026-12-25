import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import type { ParsedExcelRow } from "@/types";

export async function POST(req: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Requiere sesión de administrador" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      accountId?: string;
      fileName?: string;
      newRows?: ParsedExcelRow[];
      previousBalanceCents?: number | null;
    };

    const accountId = String(body.accountId ?? "").trim();
    const fileName = String(body.fileName ?? "extracto.xlsx").trim();
    const newRows = Array.isArray(body.newRows) ? body.newRows : [];

    if (!accountId) {
      return NextResponse.json({ error: "Falta seleccionar la cuenta destino." }, { status: 400 });
    }
    if (newRows.length === 0) {
      return NextResponse.json({ error: "No hay movimientos nuevos para guardar." }, { status: 400 });
    }

    const account = await db.getAccountById(accountId);
    if (!account) {
      return NextResponse.json({ error: "Cuenta no encontrada." }, { status: 404 });
    }

    const batch = await db.commitImportBatch({
      accountId,
      fileName,
      newRowsAsc: newRows,
      previousBalanceCents:
        typeof body.previousBalanceCents === "number" ? body.previousBalanceCents : null,
    });

    return NextResponse.json({ ok: true, batch });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error al guardar movimientos." },
      { status: 500 }
    );
  }
}
