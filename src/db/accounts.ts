import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { adminUsers as users } from "@olaine/database/schema";
import { and, eq, sql } from "drizzle-orm";
import { db } from "./client";
import { audit } from "./audit";

const derive = (text: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(text, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, value) =>
      error ? reject(error) : resolve(value),
    ),
  );
async function hash(text: string) {
  const salt = randomBytes(16).toString("hex");
  return ["scrypt-v1", salt, (await derive(text, salt)).toString("hex")].join("$");
}
async function matches(text: string, stored: string) {
  const [format, salt, digest] = stored.split("$");
  const actual = await derive(text, salt || "unknown");
  return (
    format === "scrypt-v1" &&
    !!digest &&
    /^[a-f0-9]{128}$/.test(digest) &&
    timingSafeEqual(actual, Buffer.from(digest, "hex"))
  );
}
export class AccountError extends Error {}
const validLogin = (s: string) => /^[a-z0-9._-]{1,60}$/.test(s);
export async function authenticate(login: string, password: string) {
  if (!validLogin(login) || !password || password.length > 512) return null;
  const [account] = await db.select().from(users).where(eq(users.login, login));
  if (
    !account &&
    login === "admin" &&
    process.env.ADMIN_PASSWORD &&
    process.env.ADMIN_PASSWORD !== "change-me" &&
    !(await db.select({ id: users.id }).from(users).limit(1)).length
  ) {
    const passwordHash = await hash(process.env.ADMIN_PASSWORD);
    if (!(await matches(password, passwordHash))) return null;
    return db.transaction(async (tx) => {
      if ((await tx.select({ id: users.id }).from(users).limit(1)).length) return null;
      const [first] = await tx
        .insert(users)
        .values({
          login,
          displayName: "Administrators",
          role: "admin",
          passwordHash,
          createdAt: Date.now(),
          lastLoginAt: Date.now(),
        })
        .returning();
      await audit(tx, null, "admin_users", first.id, "create", null, { login, role: first.role });
      return first;
    });
  }
  if (
    !(await matches(password, account?.passwordHash ?? "")) ||
    !account?.isActive ||
    !["admin", "editor"].includes(account.role)
  )
    return null;
  const [current] = await db
    .update(users)
    .set({ lastLoginAt: Date.now() })
    .where(
      and(
        eq(users.id, account.id),
        eq(users.sessionVersion, account.sessionVersion),
        eq(users.isActive, true),
      ),
    )
    .returning();
  return current ?? null;
}
function validatePassword(password: string) {
  if (password.length < 12 || password.length > 512)
    throw new AccountError("Parolei nepieciešamas 12–512 rakstzīmes.");
}
export async function changePassword(userId: number, version: number, current: string, password: string) {
  validatePassword(password);
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.sessionVersion, version), eq(users.isActive, true)));
  if (!user || current.length > 512 || !(await matches(current, user.passwordHash)))
    throw new AccountError("Pašreizējā parole nav pareiza.");
  if (current === password) throw new AccountError("Izvēlies citu paroli.");
  const passwordHash = await hash(password);
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: false, sessionVersion: version + 1 })
      .where(and(eq(users.id, userId), eq(users.sessionVersion, version), eq(users.isActive, true)))
      .returning();
    if (!updated) throw new AccountError("Sesija ir beigusies.");
    await audit(
      tx,
      userId,
      "admin_users",
      userId,
      "update",
      { sessionVersion: version },
      { sessionVersion: updated.sessionVersion, mustChangePassword: false },
    );
    return updated;
  });
}
export async function manageAccount(actor: number, id: number, data: FormData) {
  const login = String(data.get("login") ?? "")
      .trim()
      .toLowerCase(),
    displayName = String(data.get("displayName") ?? "").trim(),
    email = String(data.get("email") ?? "").trim() || null,
    role = String(data.get("role")),
    password = String(data.get("password") ?? "");
  if (
    !validLogin(login) ||
    !displayName ||
    displayName.length > 120 ||
    !["admin", "editor"].includes(role) ||
    (email && (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254))
  )
    throw new AccountError("Pārbaudi konta laukus.");
  if (!id || password) validatePassword(password);
  const passwordHash = password ? await hash(password) : undefined;
  const isActive = !id || data.has("active");
  if (actor === id && (!isActive || role !== "admin" || password))
    throw new AccountError("Savu piekļuvi nevar atslēgt. Paroli maini savā profilā.");
  await db.transaction(async (tx) => {
    const [owner] = await tx.select().from(users).where(eq(users.id, actor));
    if (!owner?.isActive || owner.role !== "admin" || owner.mustChangePassword)
      throw new AccountError("Nav piekļuves.");
    const fields = { login, displayName, email, role, isActive };
    const [before] = await tx.select().from(users).where(eq(users.id, id));
    const [saved] = id
      ? await tx
          .update(users)
          .set({
            ...fields,
            passwordHash,
            mustChangePassword: password ? true : undefined,
            sessionVersion: sql`${users.sessionVersion}+1`,
          })
          .where(eq(users.id, id))
          .returning()
      : await tx
          .insert(users)
          .values({ ...fields, passwordHash: passwordHash!, createdAt: Date.now() })
          .returning();
    if (!saved) throw new AccountError("Konts nav atrasts.");
    await audit(tx, actor, "admin_users", saved.id, id ? "update" : "create", before, saved);
  });
}
