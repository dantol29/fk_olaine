import { news } from "@/db/queries";
import { Newspaper, Pencil } from "lucide-react";
import Image from "next/image";
import { AdminLink } from "@/components/admin/admin-link";

import { DeleteButton } from "@/components/admin/delete-button";
import { AdminSearch } from "@/components/admin/admin-search";

import { deleteArticle } from "./actions";

export default async function AdminArticlesPage() {
  const rows = await news(undefined,-1,true);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-black">Jaunumi</h1>
        <AdminLink
          href="/admin/jaunumi/new"
          className="rounded-none bg-club-red px-4 py-2 text-sm font-semibold text-white hover:bg-club-red-dark"
        >
          + Pievienot
        </AdminLink>
      </div>
      <AdminSearch placeholder="Meklēt jaunumus…" />

      {rows.length === 0 ? (
        <p className="rounded-none bg-white p-8 text-center text-sm text-black/45 shadow-none">
          Vēl nav neviena raksta.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {rows.map((article) => (
            <div
              key={article.id}
              data-admin-search-item={`${(article.title || `Bez virsraksta · #${article.id}`)} ${article.date} ${article.category} ${article.team?.name ?? ""}`}
              className="overflow-hidden rounded-none border border-black/15 bg-white shadow-none"
            >
              <div className="relative aspect-video bg-[#f5f5f5]">
                {article.image ? (
                  <Image
                    src={article.image}
                    alt={(article.title || `Bez virsraksta · #${article.id}`)}
                    fill
                    sizes="(min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Newspaper className="h-10 w-10 text-club-muted" strokeWidth={1.5} />
                  </div>
                )}
              </div>
              <div className="p-3">
                <p className="truncate text-sm font-semibold text-black">{(article.title || `Bez virsraksta · #${article.id}`)}</p>
                <p className="text-xs text-black/45">{article.date}</p>
                <p className="mt-1 truncate text-xs font-semibold text-club-red">
                  {article.category}
                  {article.team ? ` · ${article.team.name}` : ""}
                </p>
                <div className="mt-3 flex items-center justify-end gap-2 border-t border-black/10 pt-2">
                  <AdminLink
                    href={`/admin/jaunumi/${article.id}`}
                    aria-label={`Rediģēt rakstu "${(article.title || `Bez virsraksta · #${article.id}`)}"`}
                    title="Rediģēt"
                    className="flex h-8 w-8 items-center justify-center rounded-none text-black transition hover:bg-[#f5f5f5]"
                  >
                    <Pencil className="h-4 w-4" />
                  </AdminLink>
                  <DeleteButton
                    action={deleteArticle.bind(null, article.id)}
                    confirmMessage={`Dzēst rakstu "${(article.title || `Bez virsraksta · #${article.id}`)}"?`}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
