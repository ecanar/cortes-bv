import { NextResponse } from "next/server";
import { signSessionToken, TABLET_COOKIE, verifySecret } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { pin?: string };
    const pin = String(body.pin ?? "").trim();
    if (!/^\d{4}$/.test(pin)) {
      return NextResponse.json({ error: "Ingresa un PIN de 4 números." }, { status: 400 });
    }

    const settings = await db.getSettings();
    if (!verifySecret(pin, settings.pinHash)) {
      return NextResponse.json({ error: "PIN incorrecto. Intenta de nuevo." }, { status: 401 });
    }

    const ttlSeconds = 60 * 60 * 12; // Vigencia máxima del token si la ventana sigue abierta
    const token = signSessionToken("tablet", ttlSeconds);
    const res = NextResponse.json({ ok: true });
    // Sin maxAge: cookie de sesión que se borra al cerrar la app/ventana
    res.cookies.set(TABLET_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error al validar PIN" },
      { status: 500 }
    );
  }
}
