import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { SessionState } from "@/types";

export const TABLET_COOKIE = "cortesbv_tablet";
export const ADMIN_COOKIE = "cortesbv_admin";

function getSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    "cortesbv-dev-secret-cambia-esto-en-produccion-2026"
  );
}

export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

export function verifySecret(plain: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(plain, salt, 32);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signSessionToken(role: "tablet" | "admin", ttlSeconds: number): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${role}.${exp}`;
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined,
  expectedRole: "tablet" | "admin"
): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [role, expStr, sig] = parts;
  if (role !== expectedRole) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const payload = `${role}.${expStr}`;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

export async function getSessionState(): Promise<SessionState> {
  const cookieStore = await cookies();
  const tabletToken = cookieStore.get(TABLET_COOKIE)?.value;
  const adminToken = cookieStore.get(ADMIN_COOKIE)?.value;
  return {
    tabletUnlocked: verifySessionToken(tabletToken, "tablet"),
    adminUnlocked: verifySessionToken(adminToken, "admin"),
  };
}

export async function requireTabletOrAdmin(): Promise<boolean> {
  const s = await getSessionState();
  return s.tabletUnlocked || s.adminUnlocked;
}

export async function requireAdmin(): Promise<boolean> {
  const s = await getSessionState();
  return s.adminUnlocked;
}
