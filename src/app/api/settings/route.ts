import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Requiere sesión de administrador" }, { status: 401 });
  }
  const settings = await db.getPublicSettings();
  return NextResponse.json(settings);
}

export async function PATCH(req: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Requiere sesión de administrador" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      newPin?: string;
      newAdminPassword?: string;
    };

    const newPin = body.newPin ? String(body.newPin).trim() : undefined;
    const newAdminPassword = body.newAdminPassword
      ? String(body.newAdminPassword).trim()
      : undefined;

    if (newPin !== undefined && !/^\d{4}$/.test(newPin)) {
      return NextResponse.json(
        { error: "El PIN de la tablet debe tener exactamente 4 números." },
        { status: 400 }
      );
    }

    if (newAdminPassword !== undefined && newAdminPassword.length < 4) {
      return NextResponse.json(
        { error: "La contraseña de administrador debe tener al menos 4 caracteres." },
        { status: 400 }
      );
    }

    if (!newPin && !newAdminPassword) {
      return NextResponse.json({ error: "No enviaste cambios para guardar." }, { status: 400 });
    }

    await db.updateSettings({ newPin, newAdminPassword });
    const updated = await db.getPublicSettings();
    return NextResponse.json({ ok: true, settings: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error al guardar configuración." },
      { status: 500 }
    );
  }
}
