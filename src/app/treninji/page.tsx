import type { Metadata } from "next";
import { publicTeamOptions } from "@/db/queries";

import { JoinTeamCta } from "@/components/join-team-cta";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { TrainingsDirectory } from "@/components/trainings-directory";
import { getAllTrainingsFromDb } from "@/lib/trainings-server";

export const metadata: Metadata = {
  title: "Treniņi",
  description: "FK Olaine treniņu grafiks visām komandām.",
  alternates: { canonical: "/treninji" },
};

export default async function TreninjiPage() {
  const [trainings, teams] = await Promise.all([
    getAllTrainingsFromDb(),
    publicTeamOptions(),
  ]);

  return (
    <>
      <SiteHeader />
      <main className="bg-[#fafafa]">
        <TrainingsDirectory trainings={trainings} teams={teams} />
      </main>
      <JoinTeamCta />
      <SiteFooter />
    </>
  );
}
