import type * as s from "@olaine/database/schema";
import type { GameListItem } from "./games-server";
export const kinds: Record<(typeof s.GAME_EVENT_KINDS)[number], string> = {
  goal: "Vārti",
  penalty_goal: "Soda sitiens",
  penalty_goal_10m: "10 m soda sitiens",
  own_goal: "Bumba savos vārtos",
  missed_penalty: "Nerealizēts soda sitiens",
  yellow: "Dzeltenā kartīte",
  second_yellow: "Otrā dzeltenā kartīte",
  red: "Sarkanā kartīte",
  substitution: "Maiņa",
};

export function resultLabel(game: GameListItem) {
  return [
    game.technical ? "Tehniskais rezultāts" : null,
    game.isScoreless ? "Bez rezultāta" : null,
    game.extraTime ? "Pēc papildlaika" : null,
    game.homePenalties !== null && game.awayPenalties !== null
      ? `Pēcspēles sitieni ${game.homePenalties} : ${game.awayPenalties}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
