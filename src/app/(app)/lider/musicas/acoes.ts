"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import type { AnyDb } from "@/lib/auth-core";
import { ErroAcesso } from "@/lib/ministerios/nucleo";
import { exigirUsuarioSemTroca, idSeguro } from "@/lib/ministerios/sessao";
import { editarNaBiblioteca, excluirDaBiblioteca, incluirNaBiblioteca, type DadosBiblioteca } from "@/lib/repertorio/biblioteca";
import { ErroRepertorio, linksDoFormulario } from "@/lib/repertorio/nucleo";

const banco = () => db() as unknown as AnyDb;

const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "");

function dados(f: FormData): DadosBiblioteca {
  return {
    titulo: texto(f, "titulo"),
    artista: texto(f, "artista"),
    tom: texto(f, "tom"),
    bpm: texto(f, "bpm"),
    links: linksDoFormulario(f.getAll("linkProvedor").map(String), f.getAll("linkUrl").map(String)),
    observacao: texto(f, "observacao"),
  };
}

/** Executa a ação e volta para a página; erro de regra vira mensagem, acesso negado vai para /agenda. */
async function executar(
  f: FormData,
  ok: string,
  fn: (ator: Awaited<ReturnType<typeof exigirUsuarioSemTroca>>, ministerioId: number) => Promise<unknown>,
): Promise<never> {
  const ator = await exigirUsuarioSemTroca();
  const ministerioId = idSeguro(f.get("ministerio"));
  const voltar = (chave: "erro" | "ok", msg: string): never =>
    redirect(`/lider/musicas?ministerio=${ministerioId}&${chave}=${encodeURIComponent(msg)}`);
  try {
    await fn(ator, ministerioId);
  } catch (erro) {
    if (erro instanceof ErroAcesso) redirect("/agenda");
    if (erro instanceof ErroRepertorio) return voltar("erro", erro.message);
    throw erro;
  }
  revalidatePath("/lider/musicas");
  return voltar("ok", ok);
}

export async function incluirAcao(f: FormData) {
  await executar(f, "Música incluída na biblioteca", (a, m) => incluirNaBiblioteca(banco(), a, m, dados(f)));
}

export async function editarAcao(f: FormData) {
  await executar(f, "Música atualizada", (a, m) => editarNaBiblioteca(banco(), a, m, idSeguro(f.get("musica")), dados(f)));
}

export async function excluirAcao(f: FormData) {
  await executar(f, "Música excluída da biblioteca", (a, m) => excluirDaBiblioteca(banco(), a, m, idSeguro(f.get("musica"))));
}
