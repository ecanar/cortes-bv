import { NextResponse } from "next/server";
import { requireAdmin, requireTabletOrAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import type { AccountType } from "@/types";

export async function GET() {
  if (!(await requireTabletOrAdmin())) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const accounts = await db.listAccountSummaries();
  return NextResponse.json({ accounts });
}

export async function POST(req: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Requiere sesión de administrador" }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      name?: string;
      type?: AccountType;
      color?: string;
      fileCode?: string;
    };
    const name = String(body.name ?? "").trim();
    if (!name) {
      return NextResponse.json({ error: "El nombre/apodo es obligatorio." }, { status: 400 });
    }
    const type: AccountType = body.type === "corriente" ? "corriente" : "ahorro";
    const color = String(body.color ?? "#1D4ED8").trim();
    const fileCode = String(body.fileCode ?? "").trim().toUpperCase();

    const account = await db.createAccount({ name, type, color, fileCode });
    return NextResponse.json({ account }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error al crear cuenta" },
      { status: 500 }
    );
  }
}
