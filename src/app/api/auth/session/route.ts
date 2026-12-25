import { NextResponse } from "next/server";
import { getSessionState } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET() {
  const session = await getSessionState();
  const settings = await db.getPublicSettings();
  return NextResponse.json({
    ...session,
    storageMode: settings.storageMode,
    hasCustomPin: settings.hasCustomPin,
    hasCustomAdminPassword: settings.hasCustomAdminPassword,
  });
}
