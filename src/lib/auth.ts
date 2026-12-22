import { db } from "@/db/client";
import { adminUsers } from "@olaine/database/schema";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const SESSION_COOKIE_NAME = "fko_admin_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getSecretKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET environment variable is not set");
  }
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function toBase64Url(bytes: ArrayBuffer): string {
  const binary = String.fromCharCode(...new Uint8Array(bytes));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): ArrayBuffer {
  const padLength = (4 - (value.length % 4)) % 4;
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLength);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export async function createSessionToken(user: { id: number; sessionVersion: number }): Promise<string> {
  const key = await getSecretKey();
  const expiresAt = Date.now() + SESSION_MAX_AGE_SECONDS * 1000;
  const payload = [user.id, user.sessionVersion, expiresAt].join(":");
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return `${payload}.${toBase64Url(signature)}`;
}

export async function setSession(user: { id: number; sessionVersion: number }) {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, await createSessionToken(user), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}
export async function sessionUser(token?: string) {
  if (!token) return null;
  const [payload, signature, ...extra] = token.split(".");
  if (extra.length || !signature || !/^\d+:\d+:\d+$/.test(payload)) return null;
  const [id, version, expires] = payload.split(":").map(Number);
  if (expires <= Date.now()) return null;
  try {
    if (
      !(await crypto.subtle.verify(
        "HMAC",
        await getSecretKey(),
        fromBase64Url(signature),
        new TextEncoder().encode(payload),
      ))
    )
      return null;
  } catch {
    return null;
  }
  const [user] = await db
    .select({
      id: adminUsers.id,
      login: adminUsers.login,
      role: adminUsers.role,
      displayName: adminUsers.displayName,
      mustChangePassword: adminUsers.mustChangePassword,
      sessionVersion: adminUsers.sessionVersion,
    })
    .from(adminUsers)
    .where(and(eq(adminUsers.id, id), eq(adminUsers.isActive, true), eq(adminUsers.sessionVersion, version)));
  return user && ["admin", "editor"].includes(user.role) ? user : null;
}
export async function verifySessionToken(token?: string) {
  const user = await sessionUser(token);
  return !!user && !user.mustChangePassword;
}
export async function requireAdminSession(allowPasswordChange = false) {
  const user = await sessionUser((await cookies()).get(SESSION_COOKIE_NAME)?.value);
  if (!user) redirect("/admin/login");
  if (!allowPasswordChange && user.mustChangePassword) redirect("/admin/password");
  return user;
}
export async function requireOwner() {
  const user = await requireAdminSession();
  if (user.role !== "admin") redirect("/admin/teams");
  return user;
}
