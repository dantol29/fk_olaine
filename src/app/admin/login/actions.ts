"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { SESSION_COOKIE_NAME, setSession } from "@/lib/auth";
import { authenticate } from "@/db/accounts";
import { checkRateLimit, resetRateLimit } from "@/lib/rate-limit";

export async function login(_prevState: { error?: string } | undefined, formData: FormData) {
  const headersList = await headers();
  // The reverse proxy (Apache/Passenger) appends the real client IP as the
  // LAST entry of X-Forwarded-For — any earlier entries are whatever the
  // client itself sent and are fully attacker-controlled, so reading the
  // first entry (as this used to) let anyone bypass the rate limit below
  // by sending a fresh fake value on every request.
  const forwardedFor = headersList.get("x-forwarded-for");
  const ip =
    forwardedFor
      ?.split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .pop() ?? "unknown";

  if (!(await checkRateLimit(ip))) {
    return { error: "Pārāk daudz mēģinājumu. Mēģini vēlreiz pēc 10 minūtēm." };
  }

  const password = String(formData.get("password") ?? "");

  const login = String(formData.get("login") ?? "admin")
    .trim()
    .toLowerCase();
  const user = await authenticate(login, password);
  if (!user) return { error: "Nepareizs lietotājvārds vai parole." };
  await resetRateLimit(ip);
  await setSession(user);
  redirect(user.mustChangePassword ? "/admin/password" : "/admin");
}

export async function logout() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  redirect("/admin/login");
}
