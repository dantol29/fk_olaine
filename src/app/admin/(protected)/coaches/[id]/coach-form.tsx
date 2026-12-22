"use client";

import Image from "next/image";
import { useActionState } from "react";

import { createCoach, updateCoach } from "../actions";

type Coach = {
  id: number;
  name: string;
  position: string;
  isVisible: boolean;
  photoUrl: string | null;
  coachTeams: { teamId: number; role: string }[];
};
type TeamOption = { id: number; name: string };

export function CoachForm(
  props:
    { mode: "create"; teamOptions: TeamOption[] } | { mode: "edit"; coach: Coach; teamOptions: TeamOption[] },
) {
  const action = props.mode === "create" ? createCoach : updateCoach.bind(null, props.coach.id);
  const [state, formAction, pending] = useActionState(action, undefined);
  const coach = props.mode === "edit" ? props.coach : null;
  const selectedTeamIds = new Set(coach?.coachTeams.map((ct) => ct.teamId) ?? []);

  return (
    <form action={formAction} className="max-w-md">
      <h1 className="mb-6 text-2xl font-semibold text-black">
        {props.mode === "create" ? "Jauns darbinieks" : "Rediģēt darbinieku"}
      </h1>

      <label className="block text-sm font-semibold text-black">
        Vārds, uzvārds
        <input
          type="text"
          name="name"
          required
          defaultValue={coach?.name ?? ""}
          className="mt-1.5 w-full rounded-none border border-black/15 px-3 py-2 text-sm text-black outline-none focus:border-black"
        />
      </label>

      <label className="mt-4 block text-sm font-semibold text-black">
        Amats
        <input
          type="text"
          name="position"
          placeholder="Galvenais treneris"
          required
          defaultValue={coach?.position ?? ""}
          className="mt-1.5 w-full rounded-none border border-black/15 px-3 py-2 text-sm text-black outline-none focus:border-black"
        />
      </label>

      <div className="mt-4">
        <label className="my-4 flex items-center gap-2 text-sm">
          <input type="checkbox" name="isVisible" defaultChecked={coach?.isVisible ?? true} />
          Rādīt publiskajā vietnē
        </label>
        <span className="block text-sm font-semibold text-black">Foto (nav obligāts)</span>
        {coach?.photoUrl && (
          <Image
            src={coach.photoUrl}
            alt={coach.name}
            width={80}
            height={80}
            className="mt-1.5 h-20 w-20 rounded-none object-cover"
          />
        )}
        <input
          type="file"
          name="photo"
          accept="image/*"
          className="mt-1.5 block w-full text-sm text-black file:mr-3 file:rounded-none file:border-0 file:bg-[#f5f5f5] file:px-3 file:py-2 file:text-sm file:font-semibold file:text-black hover:file:bg-black/15"
        />
        {coach?.photoUrl && (
          <label className="mt-2 flex items-center gap-2 text-sm text-black">
            <input type="checkbox" name="removePhoto" />
            Noņemt foto
          </label>
        )}
      </div>

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-black">Komandas un amati</legend>
        <div className="mt-1.5 flex flex-col gap-1.5">
          {props.teamOptions.map((team) => (
            <div key={team.id} className="grid grid-cols-2 items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-black">
                <input
                  type="checkbox"
                  name="teamIds"
                  value={team.id}
                  defaultChecked={selectedTeamIds.has(team.id)}
                />
                {team.name}
              </label>
              <input
                aria-label={`Amats komandā ${team.name}`}
                name={`role-${team.id}`}
                maxLength={100}
                className="min-w-0 border border-black/15 px-2 text-sm"
                placeholder="Pamata amats"
                defaultValue={
                  coach?.coachTeams.find((c) => c.teamId === team.id && c.role !== coach.position)?.role ?? ""
                }
              />
            </div>
          ))}
        </div>
      </fieldset>

      {state?.error && <p className="mt-3 text-sm font-semibold text-club-red">{state.error}</p>}

      <button
        type="submit"
        disabled={pending}
        className="mt-6 rounded-none bg-club-red px-4 py-2 text-sm font-semibold text-white transition hover:bg-club-red-dark disabled:opacity-50"
      >
        {pending ? "Saglabā..." : "Saglabāt"}
      </button>
    </form>
  );
}
