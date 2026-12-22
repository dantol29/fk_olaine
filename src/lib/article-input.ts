import { slugify } from "./slug";

const CATEGORIES = ["Klubs", "Komandas", "Spēles", "Treniņi", "Pasākumi"] as const;

export function parseArticleInput(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  const excerpt = String(formData.get("excerpt") ?? "").trim();
  const date = String(formData.get("date") ?? "").trim();
  const category = String(formData.get("category") ?? "");
  const teamIdRaw = String(formData.get("teamId") ?? "");
  const authorCoachIdRaw = String(formData.get("authorCoachId") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  const baseSlug = slugify(title) || `jaunums-${slugify(date)}`;

  if (!date) return { error: "Datums ir obligāts." } as const;
  if (!(CATEGORIES as readonly string[]).includes(category)) {
    return { error: "Jāizvēlas kategorija." } as const;
  }
  if (!body) return { error: "Raksta teksts ir obligāts." } as const;

  const bodyLines = body
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  return {
    baseSlug,
    title,
    excerpt,
    date,
    category: category as (typeof CATEGORIES)[number],
    teamId: teamIdRaw ? Number(teamIdRaw) : null,
    authorCoachId: authorCoachIdRaw ? Number(authorCoachIdRaw) : null,
    body: bodyLines.join("\n"),
  } as const;
}
