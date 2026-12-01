import { and, eq, gte, lt, ne } from "drizzle-orm";
import * as t from "@/db/schema";
import type { AnyDb } from "@/lib/auth-core";
import { limitesDoMes, ministeriosDoLider } from "@/lib/escala/nucleo";
import { ErroAcesso, type Ator } from "@/lib/ministerios/nucleo";
import { dataLocal } from "@/lib/recorrencia";

export interface RelatorioDoMes {
  cultos: {
    eventoId: number;
    titulo: string;
    /** AAAA-MM-DD no fuso da igreja. */
    data: string;
    inicio: Date;
    publicada: boolean;
    funcoes: { funcao: string; pessoas: string[] }[];
  }[];
  /** `porFuncao` usa o nome da função como chave. */
  contagem: { usuarioId: number; nome: string; total: number; porFuncao: Record<string, number> }[];
  /** Nomes de função usados no mês, em ordem alfabética. */
  funcoes: string[];
}

interface Linha {
  eventoId: number;
  usuarioId: number;
  nome: string;
  funcao: string;
}

const alfabetica = (a: string, b: string) => a.localeCompare(b, "pt-BR");

/** Quantas vezes cada pessoa serviu em cada função: 1 por (culto, função, pessoa). Maior total primeiro. */
export function contarPorFuncao(linhas: Linha[]): RelatorioDoMes["contagem"] {
  const vistas = new Set<string>();
  const pessoas = new Map<number, { nome: string; porFuncao: Map<string, number> }>();
  for (const l of linhas) {
    const chave = JSON.stringify([l.eventoId, l.usuarioId, l.funcao]);
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    const p = pessoas.get(l.usuarioId) ?? { nome: l.nome, porFuncao: new Map<string, number>() };
    p.porFuncao.set(l.funcao, (p.porFuncao.get(l.funcao) ?? 0) + 1);
    pessoas.set(l.usuarioId, p);
  }
  return [...pessoas]
    .map(([usuarioId, p]) => ({
      usuarioId,
      nome: p.nome,
      total: [...p.porFuncao.values()].reduce((a, b) => a + b, 0),
      porFuncao: Object.fromEntries(p.porFuncao),
    }))
    .sort((a, b) => b.total - a.total || alfabetica(a.nome, b.nome) || a.usuarioId - b.usuarioId);
}

/**
 * Quem está em cada função nos cultos do mês ("AAAA-MM") do ministério, com escala em rascunho ou publicada.
 * Vaga vazia e item recusado ficam fora; culto sem ninguém não aparece. Só para quem lidera o ministério
 * (admin: qualquer ministério ativo da igreja).
 */
export async function relatorioDoMes(db: AnyDb, ator: Ator, ministerioId: number, mes: string): Promise<RelatorioDoMes> {
  if (!(await ministeriosDoLider(db, ator)).some((m) => m.id === ministerioId)) throw new ErroAcesso();
  const { de, ate } = limitesDoMes(mes);
  const linhas = await db
    .select({
      eventoId: t.eventos.id,
      titulo: t.eventos.titulo,
      inicio: t.eventos.inicio,
      status: t.escalas.status,
      usuarioId: t.usuarios.id,
      nome: t.usuarios.nome,
      funcao: t.funcoes.nome,
    })
    .from(t.escalaItens)
    .innerJoin(t.escalas, eq(t.escalas.id, t.escalaItens.escalaId))
    .innerJoin(t.eventos, eq(t.eventos.id, t.escalas.eventoId))
    .innerJoin(t.funcoes, eq(t.funcoes.id, t.escalaItens.funcaoId))
    // Vaga vazia (usuario_id nulo) não casa com o join.
    .innerJoin(t.usuarios, eq(t.usuarios.id, t.escalaItens.usuarioId))
    .where(
      and(
        eq(t.eventos.igrejaId, ator.igrejaId),
        eq(t.escalas.ministerioId, ministerioId),
        gte(t.eventos.inicio, de),
        lt(t.eventos.inicio, ate),
        ne(t.escalaItens.status, "recusado"),
      ),
    )
    .orderBy(t.eventos.inicio, t.eventos.id);

  // Map preserva a ordem de inserção: os cultos saem por início e id, como veio a consulta.
  const eventos = new Map<number, { linha: (typeof linhas)[number]; funcoes: Map<string, Map<number, string>> }>();
  for (const l of linhas) {
    const e = eventos.get(l.eventoId) ?? { linha: l, funcoes: new Map<string, Map<number, string>>() };
    e.funcoes.set(l.funcao, (e.funcoes.get(l.funcao) ?? new Map<number, string>()).set(l.usuarioId, l.nome));
    eventos.set(l.eventoId, e);
  }
  return {
    cultos: [...eventos.values()].map(({ linha, funcoes }) => ({
      eventoId: linha.eventoId,
      titulo: linha.titulo,
      data: dataLocal(linha.inicio),
      inicio: linha.inicio,
      publicada: linha.status === "publicada",
      funcoes: [...funcoes]
        .sort(([a], [b]) => alfabetica(a, b))
        .map(([funcao, pessoas]) => ({ funcao, pessoas: [...pessoas.values()].sort(alfabetica) })),
    })),
    contagem: contarPorFuncao(linhas),
    funcoes: [...new Set(linhas.map((l) => l.funcao))].sort(alfabetica),
  };
}
