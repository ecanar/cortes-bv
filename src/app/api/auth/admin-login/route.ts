import { NextResponse } from "next/server";
import { ADMIN_COOKIE, signSessionToken, verifySecret } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { password?: string; remember?: boolean };
    const password = String(body.password ?? "");
    if (!password) {
      return NextResponse.json({ error: "Ingresa tu contraseña." }, { status: 400 });
    }

    const settings = await db.getSettings();
    if (!verifySecret(password, settings.adminPasswordHash)) {
      return NextResponse.json({ error: "Contraseña incorrecta." }, { status: 401 });
    }

    const ttlSeconds = body.remember === false ? 60 * 60 * 8 : 60 * 60 * 24 * 30; // 30 días por defecto
    const token = signSessionToken("admin", ttlSeconds);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(ADMIN_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: ttlSeconds,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error al iniciar sesión" },
      { status: 500 }
    );
  }
}
