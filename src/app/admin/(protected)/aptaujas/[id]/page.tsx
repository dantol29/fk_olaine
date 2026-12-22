import {listPolls} from "@/db/queries";
import { notFound } from "next/navigation";



import { PollForm } from "./poll-form";

export default async function AdminPollFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (id === "new") {
    return <PollForm mode="create" />;
  }

  const pollId = Number(id);
const [poll]=await listPolls(pollId);
  if (!poll) notFound();

  return <PollForm mode="edit" poll={poll} />;
}
