import { games } from "./queries";
export const fixtureFields = {
  seasonId: games.seasonId,
  seasonName: games.seasonName,
  sportName: games.sportName,
  currentSeason: games.currentSeason,
  status: games.status,
  isScoreless: games.isScoreless,
  homePenalties: games.homePenalties,
  awayPenalties: games.awayPenalties,
  extraTime: games.extraTime,
  round: games.round,
  attendance: games.attendance,
  opponentLogo: games.opponentLogo,
};
export function fixtureResult(row: {
  teamId: number;
  seasonId: number;
  seasonName: string;
  sportName: string;
  currentSeason: number;
  status: string;
  isScoreless: boolean;
  homeScore: number | null;
  awayScore: number | null;
  extraTime: boolean;
  homePenalties: number | null;
  awayPenalties: number | null;
  round: string | null;
  attendance: number | null;
}) {
  return {
    teamId: row.teamId,
    seasonId: row.seasonId,
    seasonName: row.seasonName,
    sportName: row.sportName,
    currentSeason: !!row.currentSeason,
    technical: row.status === "technical",
    isScoreless: row.isScoreless,
    extraTime: !row.isScoreless && row.extraTime,
    round: row.round,
    attendance: row.attendance,
    homeScore: row.isScoreless ? null : row.homeScore,
    awayScore: row.isScoreless ? null : row.awayScore,
    homePenalties: row.isScoreless ? null : row.homePenalties,
    awayPenalties: row.isScoreless ? null : row.awayPenalties,
  };
}
