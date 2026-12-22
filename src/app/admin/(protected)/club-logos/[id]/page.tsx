import {listLogos} from "@/db/logos";
import { notFound } from "next/navigation";



import { ClubLogoForm } from "./club-logo-form";

export default async function AdminClubLogoFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (id === "new") {
    return <ClubLogoForm mode="create" />;
  }

  const clubId = Number(id);
const [club]=await listLogos(clubId);
  if (!club) notFound();

  return <ClubLogoForm mode="edit" club={club} />;
}
