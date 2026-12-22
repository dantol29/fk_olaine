import { db } from "@/db/client";
import { adminUsers as users } from "@olaine/database/schema";
import { requireOwner } from "@/lib/auth";
import { manageAccount, AccountError } from "@/db/accounts";
import { SaveForm } from "@/components/admin/save-form";
import { revalidatePath } from "next/cache";
async function save(id: number, _: unknown, data: FormData) {
  "use server";
  const user = await requireOwner();
  try {
    await manageAccount(user.id, id, data);
  } catch (e) {
    return { error: e instanceof AccountError ? e.message : "Kontu nevar saglabāt. Pārbaudi lietotājvārdu." };
  }
  revalidatePath("/admin/accounts");
  return { message: "Saglabāts" };
}
export default async function Accounts() {
  const user = await requireOwner();
  const rows = await db
    .select({
      id: users.id,
      login: users.login,
      displayName: users.displayName,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      mustChangePassword: users.mustChangePassword,
      lastLoginAt: users.lastLoginAt,
      version: users.sessionVersion,
    })
    .from(users)
    .orderBy(users.login);
  function form(row?: (typeof rows)[number]) {
    const own = row?.id === user.id;
    return (
      <SaveForm
        action={save.bind(null, row?.id ?? 0)}
        label={row ? "Saglabāt un izbeigt sesijas" : "Izveidot kontu"}
      >
        <div className="sheet-fields">
          <label>
            Lietotājvārds
            <input name="login" defaultValue={row?.login} required maxLength={60} autoComplete="off" />
          </label>
          <label>
            Vārds un uzvārds
            <input name="displayName" required defaultValue={row?.displayName} />
          </label>
          <label>
            E-pasts
            <input type="email" name="email" defaultValue={row?.email ?? ""} />
          </label>
          <label>
            Loma
            <select name="role" defaultValue={row?.role ?? "editor"}>
              {!own && <option value="editor">Redaktors</option>}
              <option value="admin">Administrators</option>
            </select>
          </label>
          {!own && (
            <label>
              Pagaidu parole{row ? " (tikai atiestatīšanai)" : ""}
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                required={!row}
              />
            </label>
          )}
          {row && (
            <label>
              <input type="checkbox" name="active" defaultChecked={row.isActive} />
              Aktīvs
            </label>
          )}
        </div>
      </SaveForm>
    );
  }
  return (
    <div className="admin-sheet">
      <h1 className="text-2xl font-bold">Lietotāji</h1>
      <p className="mt-3">
        Redaktori pārvalda saturu un sacensības. Administratori pārvalda arī kontus un redz žurnālu.
      </p>
      <section>
        <h2>Jauns konts</h2>
        {form()}
      </section>
      <section>
        <h2>Konti</h2>
        {rows.map((r) => (
          <details key={r.id + "-" + r.version}>
            <summary>
              {r.displayName} · {r.login} · {r.role === "admin" ? "Administrators" : "Redaktors"} ·{" "}
              {!r.isActive ? "Atslēgts" : r.mustChangePassword ? "Jāmaina parole" : "Aktīvs"}
            </summary>
            <p>
              Pēdējā pieslēgšanās ·{" "}
              {r.lastLoginAt
                ? new Date(r.lastLoginAt).toLocaleString("lv-LV", { timeZone: "Europe/Riga" })
                : "—"}
            </p>
            {form(r)}
          </details>
        ))}
      </section>
    </div>
  );
}
