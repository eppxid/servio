"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import type { AnyDb } from "@/lib/auth-core";
import { ErroAcesso } from "@/lib/ministerios/nucleo";
import { exigirUsuarioSemTroca, idSeguro } from "@/lib/ministerios/sessao";
import { editarPassagem, ErroPassagem, excluirPassagem, incluirPassagem, moverPassagem } from "@/lib/passagens/nucleo";

const banco = () => db() as unknown as AnyDb;

const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "");

/** Executa a ação e volta para a tela; erro de regra vira mensagem, acesso negado vai para /agenda. */
async function executar(
  f: FormData,
  ok: string,
  fn: (ator: Awaited<ReturnType<typeof exigirUsuarioSemTroca>>, eventoId: number) => Promise<void>,
): Promise<never> {
  const ator = await exigirUsuarioSemTroca();
  const eventoId = idSeguro(f.get("evento"));
  const caminho = `/culto/${eventoId}/passagens`;
  try {
    await fn(ator, eventoId);
  } catch (erro) {
    if (erro instanceof ErroAcesso) redirect("/agenda");
    if (erro instanceof ErroPassagem) redirect(`${caminho}?erro=${encodeURIComponent(erro.message)}`);
    throw erro;
  }
  revalidatePath(caminho);
  redirect(`${caminho}?ok=${encodeURIComponent(ok)}`);
}

export async function incluirAcao(f: FormData) {
  await executar(f, "Passagem incluída", (a, e) =>
    incluirPassagem(banco(), a, e, {
      categoria: texto(f, "categoria"),
      referencia: texto(f, "referencia"),
      versao: texto(f, "versao"),
      observacao: texto(f, "observacao"),
    }),
  );
}

export async function editarAcao(f: FormData) {
  await executar(f, "Passagem atualizada", (a, e) =>
    editarPassagem(banco(), a, e, idSeguro(f.get("item")), {
      categoria: texto(f, "categoria"),
      referencia: texto(f, "referencia"),
      versao: texto(f, "versao"),
      observacao: texto(f, "observacao"),
    }),
  );
}

export async function excluirAcao(f: FormData) {
  await executar(f, "Passagem removida", (a, e) => excluirPassagem(banco(), a, e, idSeguro(f.get("item"))));
}

export async function moverAcao(f: FormData) {
  const direcao = f.get("direcao") === "descer" ? "descer" : "subir";
  await executar(f, "Ordem atualizada", (a, e) => moverPassagem(banco(), a, e, idSeguro(f.get("item")), direcao));
}
