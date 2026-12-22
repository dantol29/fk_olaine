"use server";
import { revalidatePath } from "next/cache";
import { requireAdminSession } from "@/lib/auth";
import { changeProtocol, ProtocolError, type ProtocolPart } from "@/db/protocol";

export async function saveProtocol(
  gameId: number,
  part: ProtocolPart,
  removeId: number,
  _state: unknown,
  form: FormData,
) {
  const actor = await requireAdminSession();
  try {
    await changeProtocol(gameId, part, removeId, form, actor.id);
  } catch (error) {
    return {
      error:
        error instanceof ProtocolError
          ? error.message
          : "Neizdevās saglabāt. Pārbaudi datus un vai ieraksts jau nav pievienots.",
    };
  }
  revalidatePath("/", "layout");
  return { message: "Saglabāts" };
}
