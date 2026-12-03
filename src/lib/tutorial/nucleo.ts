import { eq, sql } from "drizzle-orm";
import { usuarios } from "@/db/schema";
import type { AnyDb } from "@/lib/auth-core";
import { ministeriosDoLider } from "@/lib/escala/nucleo";
import type { Ator } from "@/lib/ministerios/nucleo";

export type PerfilTutorial = "admin" | "lider" | "voluntario";
export type TutorialConcluido = Partial<Record<PerfilTutorial, string>>;

/** Admin é admin; líder só conta se lidera algum ministério; o resto é voluntário. */
export function perfilDoTutorial(papelGlobal: string, lideraAlgum: boolean): PerfilTutorial {
  if (papelGlobal === "admin") return "admin";
  return lideraAlgum ? "lider" : "voluntario";
}

export async function perfilDoUsuario(db: AnyDb, usuario: Ator): Promise<PerfilTutorial> {
  if (usuario.papelGlobal === "admin") return "admin";
  const lidera = await ministeriosDoLider(db, usuario);
  return perfilDoTutorial(usuario.papelGlobal, lidera.length > 0);
}

export function tutorialPendente(concluido: TutorialConcluido | null | undefined, perfil: PerfilTutorial): boolean {
  return !concluido || !(perfil in concluido);
}

/** UPDATE atômico: o valor já gravado vence (`||` prefere o lado direito), então a 1ª data fica. */
export async function concluirTutorial(db: AnyDb, usuarioId: number, perfil: PerfilTutorial, agora = new Date()) {
  await db
    .update(usuarios)
    .set({
      tutorialConcluido: sql`jsonb_build_object(${perfil}::text, ${agora.toISOString()}::text) || ${usuarios.tutorialConcluido}`,
    })
    .where(eq(usuarios.id, usuarioId));
}

export async function lerTutorial(db: AnyDb, usuarioId: number): Promise<TutorialConcluido> {
  const [u] = await db
    .select({ t: usuarios.tutorialConcluido })
    .from(usuarios)
    .where(eq(usuarios.id, usuarioId))
    .limit(1);
  return u?.t ?? {};
}
