import { NextResponse } from "next/server";
import { ADMIN_COOKIE, TABLET_COOKIE } from "@/lib/auth";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { scope?: "tablet" | "admin" | "all" };
  const scope = body.scope ?? "all";
  const res = NextResponse.json({ ok: true });

  if (scope === "tablet" || scope === "all") {
    res.cookies.set(TABLET_COOKIE, "", { path: "/", maxAge: 0 });
  }
  if (scope === "admin" || scope === "all") {
    res.cookies.set(ADMIN_COOKIE, "", { path: "/", maxAge: 0 });
  }
  return res;
}
