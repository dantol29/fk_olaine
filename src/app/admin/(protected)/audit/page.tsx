import { and, desc, eq, lt } from "drizzle-orm";
import { db } from "@/db/client";
import { auditLog as log, adminUsers } from "@olaine/database/schema";
import { requireOwner } from "@/lib/auth";
import { AdminLink as Link } from "@/components/admin/admin-link";

function fields(raw: string | null) {
  if (!raw) return "—";
  try {
    return JSON.stringify(
      JSON.parse(raw),
      (key, v) => (/hash|password|token|secret|adminNote/i.test(key) ? undefined : v),
      2,
    );
  } catch {
    return "—";
  }
}
export default async function Audit({
  searchParams,
}: {
  searchParams: Promise<{ table?: string; before?: string; actor?: string }>;
}) {
  await requireOwner();
  const { table = "", before, actor = "" } = await searchParams;
  const rows = await db
    .select({ record: log, login: adminUsers.login })
    .from(log)
    .leftJoin(adminUsers, eq(adminUsers.id, log.actorUserId))
    .where(
      and(
        table ? eq(log.tableName, table) : undefined,
        actor === "admin" || actor === "sync" || actor === "system" ? eq(log.actor, actor) : undefined,
        Number(before) > 0 ? lt(log.id, Number(before)) : undefined,
      ),
    )
    .orderBy(desc(log.id))
    .limit(51);
  const tables = await db.selectDistinct({ name: log.tableName }).from(log).orderBy(log.tableName);
  return (
    <div className="admin-sheet">
      <h1 className="text-2xl font-bold">Izmaiņu žurnāls</h1>
      <form className="sheet-fields">
        <label>
          Tabula
          <select name="table" defaultValue={table}>
            <option value="">Visas</option>
            {tables.map((t) => (
              <option key={t.name}>{t.name}</option>
            ))}
          </select>
        </label>
        <label>
          Autors
          <select name="actor" defaultValue={actor}>
            <option value="">Visi</option>
            <option value="admin">Lietotājs</option>
            <option value="sync">Sinhronizācija</option>
            <option value="system">Sistēma</option>
          </select>
        </label>
        <button className="bg-black p-2 text-white">Filtrēt</button>
      </form>
      <section>
        {!rows.length && "Nav ierakstu."}
        {rows.slice(0, 50).map(({ record: r, login }) => (
          <details key={r.id}>
            <summary>
              {new Date(r.createdAt).toLocaleString("lv-LV", { timeZone: "Europe/Riga" })} ·{" "}
              {login ?? r.actor} · {r.tableName} #{r.recordKey} ·{" "}
              {{ create: "Izveidots", update: "Mainīts", delete: "Dzēsts" }[r.action]}
            </summary>
            <div className="sheet-fields">
              {[r.beforeJson, r.afterJson].map((v, i) => (
                <div key={i} className="min-w-0">
                  <strong>{i ? "Pēc" : "Pirms"}</strong>
                  <pre className="overflow-auto bg-black/5 p-3">{fields(v)}</pre>
                </div>
              ))}
            </div>
          </details>
        ))}
        {rows.length > 50 && (
          <Link
            href={"/admin/audit?" + new URLSearchParams({ table, actor, before: String(rows[49].record.id) })}
          >
            Vecāki ieraksti →
          </Link>
        )}
      </section>
    </div>
  );
}
