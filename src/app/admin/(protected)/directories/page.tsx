import { db } from "@/db/client";
import * as s from "@olaine/database/schema";
import { eq } from "drizzle-orm";
import { editDirectory, DirectoryError, type Directory } from "@/db/directories";
import { requireAdminSession } from "@/lib/auth";
import { SaveForm } from "@/components/admin/save-form";
import { AdminLink as Link } from "@/components/admin/admin-link";
import { revalidatePath } from "next/cache";
async function save(kind: Directory, id: number, remove: boolean, _: unknown, data: FormData) {
  "use server";
  const user = await requireAdminSession();
  try {
    await editDirectory(user.id, kind, id, remove, data);
  } catch (e) {
    return {
      error: e instanceof DirectoryError ? e.message : "Neizdevās saglabāt. Izmantotu ierakstu dzēst nevar.",
    };
  }
  revalidatePath("/", "layout");
  return { message: "Saglabāts" };
}
export default async function Directories() {
  await requireAdminSession();
  const [venues, opponents, sports, vNames, oNames] = await Promise.all([
    db.select().from(s.venues).orderBy(s.venues.name),
    db.select().from(s.opponents).orderBy(s.opponents.name),
    db.select().from(s.sports),
    db.select().from(s.venueAliases).where(eq(s.venueAliases.kind, "name")),
    db.select().from(s.opponentAliases).where(eq(s.opponentAliases.kind, "name")),
  ]);
  function form(
    kind: Directory,
    row?: { id: number; name: string; sportId?: number; address?: string | null },
  ) {
    const names = (kind === "venue" ? vNames : oNames)
      .filter((n) => n.ownerId === row?.id)
      .map((n) => n.value);
    return (
      <details key={row?.id ?? "add"}>
        <summary>
          {row
            ? (row.sportId ? sports.find((t) => t.id === row.sportId)?.name + " · " : "") + row.name
            : kind === "venue"
              ? "+ Jauna vieta"
              : "+ Jauns pretinieks"}
        </summary>
        <SaveForm action={save.bind(null, kind, row?.id ?? 0, false)}>
          <div className="sheet-fields">
            <label>
              Nosaukums
              <input name="name" required defaultValue={row?.name} />
            </label>
            {kind === "venue" ? (
              <label>
                Adrese
                <input name="address" defaultValue={row?.address ?? ""} />
              </label>
            ) : row ? (
              <input type="hidden" name="sportId" value={row.sportId} />
            ) : (
              <label>
                Sporta veids
                <select name="sportId" required>
                  {sports.map((sport) => (
                    <option key={sport.id} value={sport.id}>
                      {sport.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Citi nosaukumi (pa vienam rindā)
              <textarea
                className="mt-1 block w-full border border-black/20 p-2"
                name="aliases"
                defaultValue={names.join("\n")}
              />
            </label>
          </div>
        </SaveForm>
        {row && (
          <SaveForm
            action={save.bind(null, kind, row.id, true)}
            className="mt-4"
            label="Dzēst"
            confirmText={"Dzēst " + row.name + "?"}
          />
        )}
      </details>
    );
  }
  return (
    <div className="admin-sheet">
      <h1 className="text-2xl font-bold">Vietas un pretinieki</h1>
      <p className="mt-2">
        Nosaukuma maiņa attiecas arī uz agrākām spēlēm. Importam pievieno iepriekšējo nosaukumu pie citiem
        nosaukumiem.
      </p>
      <section>
        <h2>Vietas · {venues.length}</h2>
        {form("venue")}
        {venues.map((v) => form("venue", v))}
      </section>
      <section>
        <h2>Pretinieki · {opponents.length}</h2>
        <Link className="underline" href="/admin/club-logos">
          Pārvaldīt logotipus
        </Link>
        {form("opponent")}
        {opponents.map((o) => form("opponent", o))}
      </section>
    </div>
  );
}
