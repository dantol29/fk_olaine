import "server-only";
import { listLogos, saveLogo } from "@/db/logos";
export async function resolveClubLogos(names: string[]): Promise<Map<string, string | null>> {
  const logos = await listLogos();
  const byName = new Map<string, string>();
  for (const logo of logos) for (const { name } of logo.names) byName.set(name, logo.logoUrl);
  return new Map(names.map((name) => [name, byName.get(name) ?? null]));
}
export async function backfillClubLogos(scrapedLogos: Map<string, string>) {
  if (!scrapedLogos.size) return;
  const existing = await resolveClubLogos([...scrapedLogos.keys()]);
  for (const [name, url] of scrapedLogos)
    if (!existing.get(name)) await saveLogo([name], url, undefined, true);
}
