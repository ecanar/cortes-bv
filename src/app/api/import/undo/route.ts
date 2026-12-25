import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(req: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Requiere sesión de administrador" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { accountId?: string; force?: boolean };
    const accountId = String(body.accountId ?? "").trim();
    if (!accountId) {
      return NextResponse.json({ error: "Falta accountId." }, { status: 400 });
    }

    const result = await db.undoLastBatch(accountId, Boolean(body.force));
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error al deshacer última carga." },
      { status: 500 }
    );
  }
}
