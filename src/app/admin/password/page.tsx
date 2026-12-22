import { redirect } from "next/navigation";
import { AdminLink as Link } from "@/components/admin/admin-link";
import { SaveForm } from "@/components/admin/save-form";
import { requireAdminSession, setSession } from "@/lib/auth";
import { AccountError, changePassword } from "@/db/accounts";
import { logout } from "../login/actions";

async function replace(_: unknown, data: FormData) {
  "use server";
  const user = await requireAdminSession(true);
  const password = String(data.get("newPassword") ?? "");
  if (password !== data.get("confirm")) return { error: "Paroles nesakrīt." };
  try {
    await setSession(
      await changePassword(user.id, user.sessionVersion, String(data.get("current") ?? ""), password),
    );
  } catch (e) {
    return { error: e instanceof AccountError ? e.message : "Neizdevās nomainīt paroli." };
  }
  redirect("/admin/teams");
}
export default async function Password() {
  const user = await requireAdminSession(true);
  return (
    <main className="admin-sheet mx-auto max-w-lg p-6 text-black">
      <section>
        <h1 className="text-2xl font-semibold">Mana parole</h1>
        <p className="my-4">
          {user.displayName} · {user.login}
        </p>
        {user.mustChangePassword && <p className="mb-4">Pirms darba sākšanas nomaini pagaidu paroli.</p>}
        <SaveForm action={replace} label="Mainīt paroli" className="grid gap-5">
          <label>
            Pašreizējā parole
            <input name="current" type="password" autoComplete="current-password" required />
          </label>
          <label>
            Jaunā parole (vismaz 12 rakstzīmes)
            <input name="newPassword" type="password" autoComplete="new-password" minLength={12} required />
          </label>
          <label>
            Atkārto jauno paroli
            <input type="password" name="confirm" autoComplete="new-password" required />
          </label>
        </SaveForm>
        <div className="mt-8 flex justify-between">
          {!user.mustChangePassword && <Link href="/admin">Atpakaļ</Link>}
          <form action={logout}>
            <button>Iziet</button>
          </form>
        </div>
      </section>
    </main>
  );
}
