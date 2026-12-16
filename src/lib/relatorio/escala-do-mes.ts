import { and, asc, eq, gte, lt } from "drizzle-orm";
import * as t from "@/db/schema";
import type { AnyDb } from "@/lib/auth-core";
import { limitesDoMes, ministeriosDoLider } from "@/lib/escala/nucleo";
import { ErroAcesso, type Ator } from "@/lib/ministerios/nucleo";
import { dataLocal } from "@/lib/recorrencia";

export type SituacaoLinha = "confirmado" | "aguardando" | "aberta";

export interface LinhaEscala {
  funcaoId: number;
  funcao: string;
  usuarioId: number | null;
  nome: string | null;
  situacao: SituacaoLinha;
}

export interface CultoDaEscala {
  eventoId: number;
  titulo: string;
  /** AAAA-MM-DD no fuso da igreja. */
  data: string;
  situacao: "publicada" | "montagem" | "sem_escala";
  /** Só o culto publicado tem linhas. */
  linhas: LinhaEscala[];
}

export interface EscalaDoMes {
  cultos: CultoDaEscala[];
}

const alfabetica = (a: string, b: string) => a.localeCompare(b, "pt-BR");

/** Pessoas por nome e id; vagas abertas (sem usuário) no fim da função. */
function ordenar(a: LinhaEscala, b: LinhaEscala): number {
  return (
    alfabetica(a.funcao, b.funcao) ||
    a.funcaoId - b.funcaoId ||
    Number(a.usuarioId === null) - Number(b.usuarioId === null) ||
    alfabetica(a.nome ?? "", b.nome ?? "") ||
    (a.usuarioId ?? 0) - (b.usuarioId ?? 0)
  );
}

/**
 * Todos os cultos da igreja no mês ("AAAA-MM"), com a situação da escala do ministério:
 * publicada (uma linha por vaga), em montagem (rascunho com vaga; nenhum nome sai) ou sem escala.
 * Vaga sem pessoa ou recusada vira "aberta". Só para quem lidera o ministério (admin: qualquer da igreja).
 */
export async function escalaDoMes(db: AnyDb, ator: Ator, ministerioId: number, mes: string): Promise<EscalaDoMes> {
  if (!(await ministeriosDoLider(db, ator)).some((m) => m.id === ministerioId)) throw new ErroAcesso();
  const { de, ate } = limitesDoMes(mes);
  const linhas = await db
    .select({
      eventoId: t.eventos.id,
      titulo: t.eventos.titulo,
      inicio: t.eventos.inicio,
      status: t.escalas.status,
      itemId: t.escalaItens.id,
      itemStatus: t.escalaItens.status,
      funcaoId: t.funcoes.id,
      funcao: t.funcoes.nome,
      usuarioId: t.usuarios.id,
      nome: t.usuarios.nome,
    })
    .from(t.eventos)
    // O ministério fica no ON: no WHERE, o culto sem escala sumiria.
    .leftJoin(t.escalas, and(eq(t.escalas.eventoId, t.eventos.id), eq(t.escalas.ministerioId, ministerioId)))
    .leftJoin(t.escalaItens, eq(t.escalaItens.escalaId, t.escalas.id))
    .leftJoin(t.funcoes, eq(t.funcoes.id, t.escalaItens.funcaoId))
    .leftJoin(t.usuarios, eq(t.usuarios.id, t.escalaItens.usuarioId))
    .where(and(eq(t.eventos.igrejaId, ator.igrejaId), gte(t.eventos.inicio, de), lt(t.eventos.inicio, ate)))
    .orderBy(asc(t.eventos.inicio), asc(t.eventos.id), asc(t.escalaItens.id));

  // Map preserva a ordem de inserção: os cultos saem por início e id.
  const porEvento = new Map<number, { titulo: string; inicio: Date; status: "rascunho" | "publicada" | null; itens: typeof linhas }>();
  for (const l of linhas) {
    const e = porEvento.get(l.eventoId) ?? { titulo: l.titulo, inicio: l.inicio, status: l.status, itens: [] };
    if (l.itemId !== null) e.itens.push(l);
    porEvento.set(l.eventoId, e);
  }

  const cultos = [...porEvento].map(([eventoId, e]): CultoDaEscala => {
    const base = { eventoId, titulo: e.titulo, data: dataLocal(e.inicio) };
    if (e.itens.length === 0 || e.status === null) return { ...base, situacao: "sem_escala", linhas: [] };
    if (e.status === "rascunho") return { ...base, situacao: "montagem", linhas: [] };
    const abertas: LinhaEscala[] = [];
    const pessoas = new Map<string, LinhaEscala>();
    for (const i of e.itens) {
      const funcaoId = i.funcaoId as number;
      const funcao = i.funcao as string;
      if (i.usuarioId === null || i.itemStatus === "recusado") {
        abertas.push({ funcaoId, funcao, usuarioId: null, nome: null, situacao: "aberta" });
        continue;
      }
      const situacao = i.itemStatus === "confirmado" ? "confirmado" : "aguardando";
      const chave = `${funcaoId}:${i.usuarioId}`;
      const atual = pessoas.get(chave);
      if (!atual) pessoas.set(chave, { funcaoId, funcao, usuarioId: i.usuarioId, nome: i.nome, situacao });
      else if (situacao === "confirmado") atual.situacao = "confirmado";
    }
    return { ...base, situacao: "publicada", linhas: [...pessoas.values(), ...abertas].sort(ordenar) };
  });
  return { cultos };
}
