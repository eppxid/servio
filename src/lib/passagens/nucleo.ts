import { and, asc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import * as t from "@/db/schema";
import { cultoPassagens } from "@/db/schema-passagens";
import type { AnyDb } from "@/lib/auth-core";
import { exigirAcessoChat } from "@/lib/chat/nucleo";
import { ErroAcesso, type Ator } from "@/lib/ministerios/nucleo";
import { notificarUsuarios } from "@/lib/notificar";
import { formatarReferencia, interpretarReferencia, VERSOES } from "./biblia";

export class ErroPassagem extends Error {}

/** A ordem da lista é a ordem de exibição. */
export const CATEGORIAS = [
  { id: "dizimos_ofertas", nome: "Dízimos e ofertas" },
  { id: "pregacao", nome: "Pregação" },
  { id: "leitura", nome: "Leitura" },
  { id: "outros", nome: "Outros" },
] as const;

export const LIMITE_PASSAGENS = 30;
export const MAX_OBSERVACAO = 500;

export type Passagem = typeof cultoPassagens.$inferSelect;
export interface GrupoPassagens {
  categoria: string;
  nome: string;
  passagens: Passagem[];
}

const doEvento = (ator: Ator, eventoId: number) =>
  and(eq(cultoPassagens.eventoId, eventoId), eq(cultoPassagens.igrejaId, ator.igrejaId));

/** Quem acessa o chat do culto lê; devolve só as categorias que têm passagem. */
export async function listarPassagens(db: AnyDb, ator: Ator, eventoId: number) {
  const { lider } = await exigirAcessoChat(db, ator, eventoId);
  const linhas = await db
    .select()
    .from(cultoPassagens)
    .where(doEvento(ator, eventoId))
    .orderBy(asc(cultoPassagens.ordem), asc(cultoPassagens.id));
  const grupos: GrupoPassagens[] = CATEGORIAS.map((c) => ({
    categoria: c.id,
    nome: c.nome,
    passagens: linhas.filter((l) => l.categoria === c.id),
  })).filter((g) => g.passagens.length > 0);
  return { lider, grupos };
}

/** Trava a linha do evento: inclusões e trocas de ordem do mesmo culto ficam em fila. */
async function travarEvento(tx: AnyDb, eventoId: number) {
  await tx.select({ id: t.eventos.id }).from(t.eventos).where(eq(t.eventos.id, eventoId)).for("update");
}

export interface DadosPassagem {
  categoria: string;
  referencia: string;
  versao?: string;
  observacao?: string;
}

export async function incluirPassagem(db: AnyDb, ator: Ator, eventoId: number, dados: DadosPassagem) {
  await exigirAcessoChat(db, ator, eventoId);
  if (!CATEGORIAS.some((c) => c.id === dados.categoria)) throw new ErroPassagem("Categoria inválida");
  const lida = interpretarReferencia(dados.referencia.slice(0, 100));
  if (!lida) throw new ErroPassagem("Não reconheci a passagem. Ex.: Lucas 21:1-3");
  const escolhida = dados.versao?.trim() || null;
  if (escolhida && !(VERSOES as readonly string[]).includes(escolhida)) throw new ErroPassagem("Versão inválida");
  const referencia = { ...lida, versao: escolhida ?? lida.versao };
  const observacao = dados.observacao?.trim().slice(0, MAX_OBSERVACAO) || null;

  await db.transaction(async (tx) => {
    await travarEvento(tx, eventoId);
    const existentes = await tx.select().from(cultoPassagens).where(doEvento(ator, eventoId));
    const daCategoria = existentes.filter((p) => p.categoria === dados.categoria);
    const repetida = daCategoria.some(
      (p) =>
        p.livro === referencia.livro &&
        p.capitulo === referencia.capitulo &&
        p.versiculos === referencia.versiculos &&
        p.versao === referencia.versao,
    );
    if (repetida) throw new ErroPassagem("Essa passagem já está na lista");
    if (existentes.length >= LIMITE_PASSAGENS) {
      throw new ErroPassagem(`Limite de ${LIMITE_PASSAGENS} passagens por culto`);
    }
    await tx.insert(cultoPassagens).values({
      igrejaId: ator.igrejaId,
      eventoId,
      categoria: dados.categoria,
      ...referencia,
      observacao,
      ordem: Math.max(0, ...daCategoria.map((p) => p.ordem)) + 1,
      criadoPor: ator.id,
    });
  });

  await avisarEscalados(db, ator, eventoId, formatarReferencia(referencia));
}

/** Escalados em escala publicada, menos o autor. Falha de aviso não desfaz a inclusão. */
async function avisarEscalados(db: AnyDb, ator: Ator, eventoId: number, referencia: string) {
  try {
    const escalados = await db
      .selectDistinct({ usuarioId: t.escalaItens.usuarioId })
      .from(t.escalaItens)
      .innerJoin(t.escalas, eq(t.escalas.id, t.escalaItens.escalaId))
      .where(
        and(
          eq(t.escalas.eventoId, eventoId),
          eq(t.escalas.igrejaId, ator.igrejaId),
          eq(t.escalas.status, "publicada"),
          isNotNull(t.escalaItens.usuarioId),
          ne(t.escalaItens.usuarioId, ator.id),
        ),
      );
    if (escalados.length === 0) return;
    const [evento] = await db.select({ titulo: t.eventos.titulo }).from(t.eventos).where(eq(t.eventos.id, eventoId));
    await notificarUsuarios(
      ator.igrejaId,
      escalados.map((e) => e.usuarioId as number),
      { titulo: evento.titulo, corpo: `Passagem nova: ${referencia}`, url: `/culto/${eventoId}/passagens` },
    );
  } catch (e) {
    console.error("passagens: falha no aviso", (e as Error)?.message);
  }
}

/** Passagem deste culto que o ator pode excluir/mover: a própria, ou qualquer uma se for admin ou líder. */
async function exigirGestao(db: AnyDb, ator: Ator, eventoId: number, id: number) {
  const { lider } = await exigirAcessoChat(db, ator, eventoId);
  const [passagem] = await db
    .select()
    .from(cultoPassagens)
    .where(and(eq(cultoPassagens.id, id), doEvento(ator, eventoId)))
    .limit(1);
  if (!passagem) throw new ErroPassagem("Passagem não encontrada");
  if (!lider && passagem.criadoPor !== ator.id) throw new ErroAcesso();
  return passagem;
}

export async function excluirPassagem(db: AnyDb, ator: Ator, eventoId: number, id: number) {
  await exigirGestao(db, ator, eventoId, id);
  await db.delete(cultoPassagens).where(and(eq(cultoPassagens.id, id), doEvento(ator, eventoId)));
}

/** Troca a posição com a vizinha da mesma categoria. Já na ponta = nada. */
export async function moverPassagem(
  db: AnyDb,
  ator: Ator,
  eventoId: number,
  id: number,
  direcao: "subir" | "descer",
) {
  const { categoria } = await exigirGestao(db, ator, eventoId, id);
  await db.transaction(async (tx) => {
    await travarEvento(tx, eventoId);
    const lista = await tx
      .select({ id: cultoPassagens.id, ordem: cultoPassagens.ordem })
      .from(cultoPassagens)
      .where(and(doEvento(ator, eventoId), eq(cultoPassagens.categoria, categoria)))
      .orderBy(asc(cultoPassagens.ordem), asc(cultoPassagens.id));
    const i = lista.findIndex((x) => x.id === id);
    const j = direcao === "subir" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= lista.length) return;
    await tx.update(cultoPassagens).set({ ordem: lista[j].ordem }).where(eq(cultoPassagens.id, lista[i].id));
    await tx.update(cultoPassagens).set({ ordem: lista[i].ordem }).where(eq(cultoPassagens.id, lista[j].id));
  });
}

/** Contagem por evento numa consulta só. Não confere acesso: passe apenas eventos que o ator já vê. */
export async function contarPassagensPorEvento(db: AnyDb, ator: Ator, eventoIds: number[]) {
  if (eventoIds.length === 0) return new Map<number, number>();
  const linhas = await db
    .select({ eventoId: cultoPassagens.eventoId, n: sql<number>`count(*)::int` })
    .from(cultoPassagens)
    .where(and(eq(cultoPassagens.igrejaId, ator.igrejaId), inArray(cultoPassagens.eventoId, eventoIds)))
    .groupBy(cultoPassagens.eventoId);
  return new Map(linhas.map((l) => [l.eventoId, l.n]));
}

/** Texto das passagens para o WhatsApp, agrupado por categoria. */
export function textoPassagens(evento: string, grupos: GrupoPassagens[]) {
  const blocos = grupos.map((g) => {
    const linhas = g.passagens.map((p) => `- ${formatarReferencia(p)}${p.observacao ? ` — ${p.observacao}` : ""}`);
    return `${g.nome}\n${linhas.join("\n")}`;
  });
  return [`Passagens - ${evento}`, ...blocos].join("\n\n");
}
