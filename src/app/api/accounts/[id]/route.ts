import { NextResponse } from "next/server";
import { requireAdmin, requireTabletOrAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import type { AccountType } from "@/types";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await requireTabletOrAdmin())) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const { id } = await context.params;
  const summaries = await db.listAccountSummaries();
  const account = summaries.find((a) => a.id === id);
  if (!account) {
    return NextResponse.json({ error: "Cuenta no encontrada" }, { status: 404 });
  }
  return NextResponse.json({ account });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Requiere sesión de administrador" }, { status: 401 });
  }
  const { id } = await context.params;
  const body = (await req.json()) as {
    name?: string;
    type?: AccountType;
    color?: string;
    fileCode?: string;
    sortOrder?: number;
  };

  const updated = await db.updateAccount(id, {
    name: body.name,
    type: body.type,
    color: body.color,
    fileCode: body.fileCode,
    sortOrder: body.sortOrder,
  });
  if (!updated) {
    return NextResponse.json({ error: "Cuenta no encontrada" }, { status: 404 });
  }
  return NextResponse.json({ account: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Requiere sesión de administrador" }, { status: 401 });
  }
  const { id } = await context.params;
  const ok = await db.deleteAccount(id);
  if (!ok) {
    return NextResponse.json({ error: "Cuenta no encontrada" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
