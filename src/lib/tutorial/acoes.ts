"use server";

import { db } from "@/db";
import { exigirUsuario } from "@/lib/auth";
import { concluirTutorial, perfilDoUsuario } from "./nucleo";

/** O perfil é recalculado no servidor; o cliente não escolhe qual tutorial conclui. */
export async function concluirTutorialAcao() {
  const usuario = await exigirUsuario();
  const perfil = await perfilDoUsuario(db(), usuario);
  await concluirTutorial(db(), usuario.id, perfil);
  return { ok: true as const };
}
