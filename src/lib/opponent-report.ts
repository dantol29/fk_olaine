import { load } from "cheerio";
import { normalizeLffText } from "./lff-fetch";
export type Report = {
  team: string;
  players: { name: string; number: string; starter: boolean }[];
  coaches: string[];
};
export function parseReport(
  html: string,
  side: "home" | "away",
  expected: string,
  aliases: string[] = [],
): Report {
  const $ = load(html);
  const table = $("table.teams").first();
  const column = side === "home" ? 1 : 4;
  const team = normalizeLffText(table.find("tr.clubs th").eq(column).text());
  if (!team || ![expected, ...aliases].some((name) => normalizeLffText(name) === team))
    throw new Error("Pretinieka nosaukums nesakrīt.");
  const players: Report["players"] = [],
    coaches: string[] = [];
  table.find("tr.firstteam,tr.bench,tr.coaches").each((_, row) => {
    const fields = $(row).children("td");
    const name = normalizeLffText(fields.eq(column).clone().find("ul").remove().end().text());
    if (!name) return;
    if ($(row).hasClass("coaches")) coaches.push(name);
    else
      players.push({
        name,
        number: normalizeLffText(fields.eq(column - 1).text()),
        starter: $(row).hasClass("firstteam"),
      });
  });
  if (!players.length) throw new Error("Nav pieejams pretinieka sastāvs.");
  return { team, players, coaches };
}
export function readReport(raw: string | null): Report | null {
  if (!raw) return null;
  try {
    const report = JSON.parse(raw) as Report;
    if (
      typeof report.team === "string" &&
      Array.isArray(report.players) &&
      report.players.every(
        (p) => typeof p.name === "string" && typeof p.number === "string" && typeof p.starter === "boolean",
      ) &&
      Array.isArray(report.coaches) &&
      report.coaches.every((c) => typeof c === "string")
    )
      return report;
  } catch {}
  return null;
}
