import { NextResponse } from "next/server";
import { requireTabletOrAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await requireTabletOrAdmin())) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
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
