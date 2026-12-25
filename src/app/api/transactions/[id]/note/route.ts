import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await requireAdmin())) {
    return NextResponse.json(
      { error: "Solo el administrador puede editar notas." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const body = (await req.json()) as { note?: string };
  const note = String(body.note ?? "");

  const updated = await db.updateTransactionNote(id, note);
  if (!updated) {
    return NextResponse.json({ error: "Movimiento no encontrado" }, { status: 404 });
  }
  return NextResponse.json({ transaction: updated });
}
