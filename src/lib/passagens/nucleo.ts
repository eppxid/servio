import { and, asc, eq, gte, inArray, isNotNull, lt, ne, sql } from "drizzle-orm";
import { addDays } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import * as t from "@/db/schema";
import { cultoPassagens } from "@/db/schema-passagens";
import type { AnyDb } from "@/lib/auth-core";
import { exigirAcessoChat } from "@/lib/chat/nucleo";
import { ErroAcesso, type Ator } from "@/lib/ministerios/nucleo";
import { notificarUsuarios } from "@/lib/notificar";
import { FUSO } from "@/lib/recorrencia";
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

/**
 * Qualquer usuário da igreja do culto acessa as passagens. `lider` vem do acesso ao chat do culto
 * (admin ou líder de escala publicada); quem não passa nele segue com `lider = false`.
 */
export async function acessoPassagens(db: AnyDb, ator: Ator, eventoId: number): Promise<{ lider: boolean }> {
  const [evento] = await db
    .select({ id: t.eventos.id })
    .from(t.eventos)
    .where(and(eq(t.eventos.id, eventoId), eq(t.eventos.igrejaId, ator.igrejaId)))
    .limit(1);
  if (!evento) throw new ErroAcesso();
  try {
    const { lider } = await exigirAcessoChat(db, ator, eventoId);
    return { lider };
  } catch (e) {
    if (e instanceof ErroAcesso) return { lider: false };
    throw e;
  }
}

/** Lê as passagens do culto; devolve só as categorias que têm passagem. */
export async function listarPassagens(db: AnyDb, ator: Ator, eventoId: number) {
  const { lider } = await acessoPassagens(db, ator, eventoId);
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

/** Valida e normaliza os campos de uma passagem (inclusão e edição). */
function validarDados(dados: DadosPassagem) {
  if (!CATEGORIAS.some((c) => c.id === dados.categoria)) throw new ErroPassagem("Categoria inválida");
  const lida = interpretarReferencia(dados.referencia.slice(0, 100));
  if (!lida) throw new ErroPassagem("Não reconheci a passagem. Ex.: Lucas 21:1-3");
  const escolhida = dados.versao?.trim() || null;
  if (escolhida && !(VERSOES as readonly string[]).includes(escolhida)) throw new ErroPassagem("Versão inválida");
  const referencia = { ...lida, versao: escolhida ?? lida.versao };
  const observacao = dados.observacao?.trim().slice(0, MAX_OBSERVACAO) || null;
  return { referencia, observacao };
}

const mesmaReferencia = (p: Passagem, r: { livro: string; capitulo: number; versiculos: string | null; versao: string | null }) =>
  p.livro === r.livro && p.capitulo === r.capitulo && p.versiculos === r.versiculos && p.versao === r.versao;

export async function incluirPassagem(db: AnyDb, ator: Ator, eventoId: number, dados: DadosPassagem) {
  await acessoPassagens(db, ator, eventoId);
  const { referencia, observacao } = validarDados(dados);

  await db.transaction(async (tx) => {
    await travarEvento(tx, eventoId);
    const existentes = await tx.select().from(cultoPassagens).where(doEvento(ator, eventoId));
    const daCategoria = existentes.filter((p) => p.categoria === dados.categoria);
    if (daCategoria.some((p) => mesmaReferencia(p, referencia))) throw new ErroPassagem("Essa passagem já está na lista");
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

/** Passagem deste culto. `excluir` exige ser o autor ou líder; `mover` basta ser do culto. */
async function exigirGestao(db: AnyDb, ator: Ator, eventoId: number, id: number, acao: "mover" | "excluir") {
  const { lider } = await acessoPassagens(db, ator, eventoId);
  const [passagem] = await db
    .select()
    .from(cultoPassagens)
    .where(and(eq(cultoPassagens.id, id), doEvento(ator, eventoId)))
    .limit(1);
  if (!passagem) throw new ErroPassagem("Passagem não encontrada");
  if (acao === "excluir" && !lider && passagem.criadoPor !== ator.id) throw new ErroAcesso();
  return passagem;
}

export async function excluirPassagem(db: AnyDb, ator: Ator, eventoId: number, id: number) {
  await exigirGestao(db, ator, eventoId, id, "excluir");
  await db.delete(cultoPassagens).where(and(eq(cultoPassagens.id, id), doEvento(ator, eventoId)));
}

/** Troca os dados de uma passagem. `criadoPor` e a ordem (na mesma categoria) ficam; não avisa ninguém. */
export async function editarPassagem(db: AnyDb, ator: Ator, eventoId: number, id: number, dados: DadosPassagem) {
  await acessoPassagens(db, ator, eventoId);
  const { referencia, observacao } = validarDados(dados);
  await db.transaction(async (tx) => {
    await travarEvento(tx, eventoId);
    const [atual] = await tx
      .select()
      .from(cultoPassagens)
      .where(and(eq(cultoPassagens.id, id), doEvento(ator, eventoId)))
      .limit(1);
    if (!atual) throw new ErroPassagem("Passagem não encontrada");
    const outras = (
      await tx
        .select()
        .from(cultoPassagens)
        .where(and(doEvento(ator, eventoId), eq(cultoPassagens.categoria, dados.categoria), ne(cultoPassagens.id, id)))
    );
    if (outras.some((p) => mesmaReferencia(p, referencia))) throw new ErroPassagem("Essa passagem já está na lista");
    const ordem =
      atual.categoria === dados.categoria ? atual.ordem : Math.max(0, ...outras.map((p) => p.ordem)) + 1;
    await tx
      .update(cultoPassagens)
      .set({ categoria: dados.categoria, ...referencia, observacao, ordem })
      .where(eq(cultoPassagens.id, id));
  });
}

/** Troca a posição com a vizinha da mesma categoria. Já na ponta = nada. */
export async function moverPassagem(
  db: AnyDb,
  ator: Ator,
  eventoId: number,
  id: number,
  direcao: "subir" | "descer",
) {
  const { categoria } = await exigirGestao(db, ator, eventoId, id, "mover");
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

/** Cultos da igreja de hoje (00:00 em FUSO) até hoje + 14 dias, com a contagem de passagens. */
export async function listarCultosProximos(db: AnyDb, ator: Ator, agora: Date) {
  const hoje = formatInTimeZone(agora, FUSO, "yyyy-MM-dd");
  const de = fromZonedTime(`${hoje}T00:00:00`, FUSO);
  const ate = fromZonedTime(`${formatInTimeZone(addDays(de, 15), FUSO, "yyyy-MM-dd")}T00:00:00`, FUSO);
  const cultos = await db
    .select({ id: t.eventos.id, titulo: t.eventos.titulo, inicio: t.eventos.inicio })
    .from(t.eventos)
    .where(and(eq(t.eventos.igrejaId, ator.igrejaId), gte(t.eventos.inicio, de), lt(t.eventos.inicio, ate)))
    .orderBy(asc(t.eventos.inicio), asc(t.eventos.id));
  const contagem = await contarPassagensPorEvento(db, ator, cultos.map((c) => c.id));
  return cultos.map((c) => ({ ...c, passagens: contagem.get(c.id) ?? 0 }));
}

/** "Nenhuma passagem" / "1 passagem" / "N passagens". */
export const textoContagem = (n: number) => (n === 0 ? "Nenhuma passagem" : n === 1 ? "1 passagem" : `${n} passagens`);

/** Texto das passagens para o WhatsApp, agrupado por categoria. */
export function textoPassagens(evento: string, grupos: GrupoPassagens[]) {
  const blocos = grupos.map((g) => {
    const linhas = g.passagens.map((p) => `- ${formatarReferencia(p)}${p.observacao ? ` — ${p.observacao}` : ""}`);
    return `${g.nome}\n${linhas.join("\n")}`;
  });
  return [`Passagens - ${evento}`, ...blocos].join("\n\n");
}
