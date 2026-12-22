"use client";

import { useActionState } from "react";

import { createTeam, updateTeam } from "../actions";

type Team = {
  id: number;
  name: string;
  isMain: boolean;
  isActive: boolean;
  sort: number;
  sportId: number;
  gender: string;
};

export function TeamForm(
  props: { sports: { id: number; name: string }[] } & ({ mode: "create" } | { mode: "edit"; team: Team }),
) {
  const action = props.mode === "create" ? createTeam : updateTeam.bind(null, props.team.id);
  const [state, formAction, pending] = useActionState(action, undefined);

  return (
    <form action={formAction} className="max-w-md">
      <h1 className="mb-6 text-2xl font-semibold text-black">
        {props.mode === "create" ? "Jauna komanda" : "Rediģēt komandu"}
      </h1>

      <label className="block text-sm font-semibold text-black">
        Nosaukums
        <input
          type="text"
          name="name"
          required
          defaultValue={props.mode === "edit" ? props.team.name : ""}
          className="mt-1.5 w-full rounded-none border border-black/15 px-3 py-2 text-sm text-black outline-none focus:border-black"
        />
      </label>

      <div className="admin-sheet">
        <div className="sheet-fields">
          <label>
            Sporta veids
            {props.mode === "edit" && <input type="hidden" name="sportId" value={props.team.sportId} />}
            <select
              name="sportId"
              disabled={props.mode === "edit"}
              defaultValue={props.mode === "edit" ? props.team.sportId : props.sports[0]?.id}
            >
              {props.sports.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Komandas grupa
            <select name="gender" defaultValue={props.mode === "edit" ? props.team.gender : "female"}>
              <option value="female">Sievietes</option>
              <option value="male">Vīrieši</option>
              <option value="mixed">Jaukta</option>
            </select>
          </label>
        </div>
      </div>
      <label className="mt-4 block text-sm font-semibold text-black">
        Secība
        <input
          type="number"
          name="sort"
          required
          step={1}
          min={-2147483648}
          max={2147483647}
          defaultValue={props.mode === "edit" ? props.team.sort : 0}
          className="mt-1.5 w-full rounded-none border border-black/15 px-3 py-2 text-sm text-black outline-none focus:border-black"
        />
        <span className="mt-1 block text-sm font-normal text-black/55">
          Mazāks skaitlis parādās augstāk. Ja skaitļi sakrīt, komandas tiek sakārtotas pēc nosaukuma.
        </span>
      </label>

      <label className="mt-6 flex items-start gap-3 text-sm font-semibold">
        <input
          type="checkbox"
          name="isActive"
          defaultChecked={props.mode === "create" || props.team.isActive}
          className="mt-0.5 size-4 shrink-0 accent-black"
        />
        Rādīt publiskajā vietnē
      </label>
      <label className="mt-6 flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          name="isMain"
          defaultChecked={props.mode === "edit" && props.team.isMain}
          className="mt-0.5 size-4 shrink-0 accent-black"
        />
        <span>
          <span className="block font-semibold">Galvenā komanda</span>
          <span className="mt-1 block text-black/55">
            Aizstāj šī sporta veida pašreizējo galveno komandu.
          </span>
        </span>
      </label>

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
