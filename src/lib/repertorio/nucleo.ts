import { and, asc, desc, eq, inArray, lt, max, ne, sql } from "drizzle-orm";
import * as t from "@/db/schema";
import { repertorioItens, repertorioLinks } from "@/db/schema-repertorio";
import { type AnyDb } from "@/lib/auth-core";
import { ministeriosLiderados } from "@/lib/escala/nucleo";
import { ErroAcesso, type Ator } from "@/lib/ministerios/nucleo";
import { NOME, PROVEDORES, validarLink, type Servico } from "./links";

export class ErroRepertorio extends Error {}

export interface DadosMusica {
  titulo: string;
  artista?: string;
  tom?: string;
  /** Um link por provedor, no máximo `MAX_LINKS`. `provedor` vem do formulário, por isso é validado em `limpar`. */
  links?: { provedor: string; url: string }[];
  observacao?: string;
}

const MAX_LINKS = PROVEDORES.length;

/** Junta os campos repetidos `linkProvedor`/`linkUrl` do formulário (mesma posição = mesma linha). */
export function linksDoFormulario(provedores: string[], urls: string[]) {
  if (provedores.length !== urls.length) throw new ErroRepertorio("Links inválidos");
  return provedores.map((provedor, i) => ({ provedor, url: urls[i] }));
}

export interface Acesso {
  escalaId: number;
  lider: boolean;
  /** O ator lidera (de fato) algum ministério com escala no evento: a volta é para a tela do culto. */
  liderNoEvento: boolean;
}

/**
 * Acesso do ator aos repertórios de um evento, calculado uma vez (sem consulta por ministério).
 * Chave = ministério com escala no evento. Edita: admin ou líder do ministério. Lê: quem edita; líder de
 * fato de qualquer ministério **dele** com escala no evento, em qualquer status (o líder prepara slides e
 * escala antes de publicar — diferente do chat, que exige escala publicada); ou escalado em escala publicada.
 */
async function acessosDoEvento(db: AnyDb, ator: Ator, eventoId: number) {
  const acessos = new Map<number, Acesso>();
  const escalas = await db
    .select({ id: t.escalas.id, ministerioId: t.escalas.ministerioId, status: t.escalas.status })
    .from(t.escalas)
    .where(and(eq(t.escalas.igrejaId, ator.igrejaId), eq(t.escalas.eventoId, eventoId)));
  if (escalas.length === 0) return acessos;

  const admin = ator.papelGlobal === "admin";
  const liderados = new Set((await ministeriosLiderados(db, ator)).map((m) => m.id));
  const edita = (ministerioId: number) => admin || liderados.has(ministerioId);
  const liderNoEvento = escalas.some((e) => liderados.has(e.ministerioId));
  let le = liderNoEvento;
  if (!le && !admin) {
    const publicadas = escalas.filter((e) => e.status === "publicada").map((e) => e.id);
    if (publicadas.length > 0) {
      const [escalado] = await db
        .select({ id: t.escalaItens.id })
        .from(t.escalaItens)
        .where(
          and(
            eq(t.escalaItens.igrejaId, ator.igrejaId),
            eq(t.escalaItens.usuarioId, ator.id),
            inArray(t.escalaItens.escalaId, publicadas),
          ),
        )
        .limit(1);
      le = Boolean(escalado);
    }
  }
  for (const e of escalas) {
    const lider = edita(e.ministerioId);
    if (lider || le) acessos.set(e.ministerioId, { escalaId: e.id, lider, liderNoEvento });
  }
  return acessos;
}

/** Líder do ministério/admin edita; quem tem acesso ao culto (ver `acessosDoEvento`) só lê; outro = ErroAcesso (403). */
export async function exigirAcessoRepertorio(db: AnyDb, ator: Ator, eventoId: number, ministerioId: number): Promise<Acesso> {
  const acesso = (await acessosDoEvento(db, ator, eventoId)).get(ministerioId);
  if (!acesso) throw new ErroAcesso();
  return acesso;
}

export async function listarRepertorio(db: AnyDb, ator: Ator, eventoId: number, ministerioId: number) {
  const acesso = await exigirAcessoRepertorio(db, ator, eventoId, ministerioId);
  const itens = await db
    .select()
    .from(repertorioItens)
    .where(and(eq(repertorioItens.escalaId, acesso.escalaId), eq(repertorioItens.igrejaId, ator.igrejaId)))
    .orderBy(asc(repertorioItens.ordem), asc(repertorioItens.id));
  const links = await linksDosItens(db, ator.igrejaId, itens.map((i) => i.id));
  return { ...acesso, itens: itens.map((i) => ({ ...i, links: links.get(i.id) ?? [] })) };
}

type LinkMusica = { provedor: Servico; url: string };

/** Links de vários itens numa consulta só, na ordem de exibição de `PROVEDORES`. */
async function linksDosItens(db: AnyDb, igrejaId: number, itemIds: number[]) {
  const mapa = new Map<number, LinkMusica[]>();
  if (itemIds.length === 0) return mapa;
  const linhas = await db
    .select({ itemId: repertorioLinks.itemId, provedor: repertorioLinks.provedor, url: repertorioLinks.url })
    .from(repertorioLinks)
    .where(and(eq(repertorioLinks.igrejaId, igrejaId), inArray(repertorioLinks.itemId, itemIds)));
  for (const l of linhas) mapa.set(l.itemId, [...(mapa.get(l.itemId) ?? []), { provedor: l.provedor, url: l.url }]);
  for (const lista of mapa.values()) lista.sort((a, b) => PROVEDORES.indexOf(a.provedor) - PROVEDORES.indexOf(b.provedor));
  return mapa;
}

function limpar(d: DadosMusica) {
  const titulo = d.titulo.trim();
  if (!titulo) throw new ErroRepertorio("Informe o título da música");
  const corte = (v: string | undefined, limite: number) => v?.trim().slice(0, limite) || null;
  const preenchidos = (d.links ?? []).filter((l) => l.url.trim());
  if (preenchidos.some((l) => !PROVEDORES.includes(l.provedor as Servico))) throw new ErroRepertorio("Links inválidos");
  const vistos = new Set<string>();
  for (const l of preenchidos) {
    if (vistos.has(l.provedor)) throw new ErroRepertorio(`Só um link do ${NOME[l.provedor as Servico]} por música`);
    vistos.add(l.provedor);
  }
  if (preenchidos.length > MAX_LINKS) throw new ErroRepertorio(`No máximo ${MAX_LINKS} links por música`);
  const links = preenchidos.map((l) => {
    const r = validarLink(l.provedor as Servico, l.url);
    if (!r.ok) throw new ErroRepertorio(r.erro);
    return { provedor: l.provedor as Servico, url: r.url as string };
  });
  return {
    item: {
      titulo: titulo.slice(0, 200),
      artista: corte(d.artista, 200),
      tom: corte(d.tom, 10),
      observacao: corte(d.observacao, 500),
    },
    links,
  };
}

async function gravarLinks(db: AnyDb, igrejaId: number, itemId: number, links: LinkMusica[]) {
  if (links.length === 0) return;
  await db
    .insert(repertorioLinks)
    .values(links.map((l, i) => ({ igrejaId, itemId, provedor: l.provedor, url: l.url, ordem: i + 1 })));
}

async function exigirEdicao(db: AnyDb, ator: Ator, eventoId: number, ministerioId: number) {
  const acesso = await exigirAcessoRepertorio(db, ator, eventoId, ministerioId);
  if (!acesso.lider) throw new ErroAcesso();
  return acesso;
}

export async function incluirMusica(db: AnyDb, ator: Ator, eventoId: number, ministerioId: number, dados: DadosMusica) {
  const { escalaId } = await exigirEdicao(db, ator, eventoId, ministerioId);
  const { item, links } = limpar(dados);
  await db.transaction(async (tx) => {
    const [{ m }] = await tx
      .select({ m: max(repertorioItens.ordem) })
      .from(repertorioItens)
      .where(eq(repertorioItens.escalaId, escalaId));
    const [novo] = await tx
      .insert(repertorioItens)
      .values({ igrejaId: ator.igrejaId, escalaId, ordem: (m ?? 0) + 1, criadoPor: ator.id, ...item })
      .returning({ id: repertorioItens.id });
    await gravarLinks(tx, ator.igrejaId, novo.id, links);
  });
}

async function itemDaEscala(db: AnyDb, escalaId: number, itemId: number) {
  const [i] = await db
    .select()
    .from(repertorioItens)
    .where(and(eq(repertorioItens.id, itemId), eq(repertorioItens.escalaId, escalaId)))
    .limit(1);
  if (!i) throw new ErroRepertorio("Música não encontrada");
  return i;
}

export async function editarMusica(
  db: AnyDb,
  ator: Ator,
  eventoId: number,
  ministerioId: number,
  itemId: number,
  dados: DadosMusica,
) {
  const { escalaId } = await exigirEdicao(db, ator, eventoId, ministerioId);
  await itemDaEscala(db, escalaId, itemId);
  const { item, links } = limpar(dados);
  await db.transaction(async (tx) => {
    await tx.update(repertorioItens).set(item).where(eq(repertorioItens.id, itemId));
    await tx.delete(repertorioLinks).where(eq(repertorioLinks.itemId, itemId));
    await gravarLinks(tx, ator.igrejaId, itemId, links);
  });
}

export async function excluirMusica(db: AnyDb, ator: Ator, eventoId: number, ministerioId: number, itemId: number) {
  const { escalaId } = await exigirEdicao(db, ator, eventoId, ministerioId);
  await itemDaEscala(db, escalaId, itemId);
  await db.delete(repertorioItens).where(eq(repertorioItens.id, itemId));
  await renumerar(db, escalaId);
}

/** Troca a posição com a vizinha. Já na ponta = nada. */
export async function moverMusica(
  db: AnyDb,
  ator: Ator,
  eventoId: number,
  ministerioId: number,
  itemId: number,
  direcao: "subir" | "descer",
) {
  const { escalaId } = await exigirEdicao(db, ator, eventoId, ministerioId);
  await itemDaEscala(db, escalaId, itemId);
  await renumerar(db, escalaId);
  const lista = await db
    .select({ id: repertorioItens.id, ordem: repertorioItens.ordem })
    .from(repertorioItens)
    .where(eq(repertorioItens.escalaId, escalaId))
    .orderBy(asc(repertorioItens.ordem));
  const i = lista.findIndex((x) => x.id === itemId);
  const j = direcao === "subir" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= lista.length) return;
  await db.update(repertorioItens).set({ ordem: lista[j].ordem }).where(eq(repertorioItens.id, lista[i].id));
  await db.update(repertorioItens).set({ ordem: lista[i].ordem }).where(eq(repertorioItens.id, lista[j].id));
}

/** Deixa a ordem em 1..n sem buracos. */
async function renumerar(db: AnyDb, escalaId: number) {
  const lista = await db
    .select({ id: repertorioItens.id })
    .from(repertorioItens)
    .where(eq(repertorioItens.escalaId, escalaId))
    .orderBy(asc(repertorioItens.ordem), asc(repertorioItens.id));
  for (const [n, x] of lista.entries()) {
    await db.update(repertorioItens).set({ ordem: n + 1 }).where(eq(repertorioItens.id, x.id));
  }
}

/** Últimos 10 eventos anteriores do mesmo ministério que têm repertório. */
export async function eventosParaCopiar(db: AnyDb, ator: Ator, eventoId: number, ministerioId: number) {
  const { escalaId } = await exigirEdicao(db, ator, eventoId, ministerioId);
  const [atual] = await db.select({ inicio: t.eventos.inicio }).from(t.eventos).where(eq(t.eventos.id, eventoId)).limit(1);
  return db
    .select({ eventoId: t.eventos.id, titulo: t.eventos.titulo, inicio: t.eventos.inicio })
    .from(t.escalas)
    .innerJoin(t.eventos, eq(t.eventos.id, t.escalas.eventoId))
    .where(
      and(
        eq(t.escalas.igrejaId, ator.igrejaId),
        eq(t.escalas.ministerioId, ministerioId),
        ne(t.escalas.id, escalaId),
        lt(t.eventos.inicio, atual?.inicio ?? new Date()),
        sql`exists (select 1 from ${repertorioItens} where ${repertorioItens.escalaId} = ${t.escalas.id})`,
      ),
    )
    .orderBy(desc(t.eventos.inicio))
    .limit(10);
}

/** Acrescenta ao fim as músicas do outro evento (mesmo ministério e igreja). */
export async function copiarRepertorio(
  db: AnyDb,
  ator: Ator,
  eventoId: number,
  ministerioId: number,
  origemEventoId: number,
) {
  const { escalaId } = await exigirEdicao(db, ator, eventoId, ministerioId);
  const [origem] = await db
    .select({ id: t.escalas.id })
    .from(t.escalas)
    .where(
      and(
        eq(t.escalas.igrejaId, ator.igrejaId),
        eq(t.escalas.eventoId, origemEventoId),
        eq(t.escalas.ministerioId, ministerioId),
      ),
    )
    .limit(1);
  if (!origem || origem.id === escalaId) throw new ErroRepertorio("Evento de origem inválido");
  const itens = await db
    .select()
    .from(repertorioItens)
    .where(eq(repertorioItens.escalaId, origem.id))
    .orderBy(asc(repertorioItens.ordem), asc(repertorioItens.id));
  if (itens.length === 0) throw new ErroRepertorio("O evento escolhido não tem repertório");
  const links = await linksDosItens(db, ator.igrejaId, itens.map((i) => i.id));
  await db.transaction(async (tx) => {
    const [{ m }] = await tx
      .select({ m: max(repertorioItens.ordem) })
      .from(repertorioItens)
      .where(eq(repertorioItens.escalaId, escalaId));
    let ordem = m ?? 0;
    for (const i of itens) {
      const [novo] = await tx
        .insert(repertorioItens)
        .values({
          igrejaId: ator.igrejaId,
          escalaId,
          ordem: ++ordem,
          titulo: i.titulo,
          artista: i.artista,
          tom: i.tom,
          observacao: i.observacao,
          criadoPor: ator.id,
        })
        .returning({ id: repertorioItens.id });
      await gravarLinks(tx, ator.igrejaId, novo.id, links.get(i.id) ?? []);
    }
  });
  return itens.length;
}

/** Quantidade de músicas por escala. */
export async function contagemPorEscala(db: AnyDb, igrejaId: number, escalaIds: number[]) {
  if (escalaIds.length === 0) return new Map<number, number>();
  const linhas = await db
    .select({ escalaId: repertorioItens.escalaId, n: sql<number>`count(*)::int` })
    .from(repertorioItens)
    .where(and(eq(repertorioItens.igrejaId, igrejaId), inArray(repertorioItens.escalaId, escalaIds)))
    .groupBy(repertorioItens.escalaId);
  return new Map(linhas.map((l) => [l.escalaId, l.n]));
}

/**
 * Links de repertório por escala: só entram escalas com música ou em que o ator é líder.
 * Alimenta o card da agenda e o detalhe do evento.
 */
export async function linksDeRepertorio(db: AnyDb, ator: Ator, escalaIds: number[]) {
  const mapa = new Map<number, { eventoId: number; ministerioId: number; musicas: number; lider: boolean }>();
  if (escalaIds.length === 0) return mapa;
  const escalas = await db
    .select({ id: t.escalas.id, eventoId: t.escalas.eventoId, ministerioId: t.escalas.ministerioId })
    .from(t.escalas)
    .where(and(eq(t.escalas.igrejaId, ator.igrejaId), inArray(t.escalas.id, escalaIds)));
  const contagem = await contagemPorEscala(db, ator.igrejaId, escalaIds);
  const admin = ator.papelGlobal === "admin";
  const liderados = new Set((await ministeriosLiderados(db, ator)).map((m) => m.id));
  for (const e of escalas) {
    const lider = admin || liderados.has(e.ministerioId);
    const musicas = contagem.get(e.id) ?? 0;
    if (lider || musicas > 0) mapa.set(e.id, { eventoId: e.eventoId, ministerioId: e.ministerioId, musicas, lider });
  }
  return mapa;
}

/** Texto do repertório para o WhatsApp. */
export function textoRepertorio(
  evento: string,
  ministerio: string,
  itens: { titulo: string; artista: string | null; tom: string | null }[],
) {
  const linhas = itens.map(
    (i, n) => `${n + 1}. ${i.titulo}${i.artista ? ` - ${i.artista}` : ""}${i.tom ? ` (tom ${i.tom})` : ""}`,
  );
  return `Repertório - ${ministerio} - ${evento}\n${linhas.join("\n")}`;
}

export const linkWhatsAppTexto = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;

/**
 * Repertórios do evento que o ator pode ver e que têm música ou que ele edita (um por ministério).
 * O acesso é calculado uma vez para o evento.
 */
export async function linksDoEvento(db: AnyDb, ator: Ator, eventoId: number) {
  const acessos = await acessosDoEvento(db, ator, eventoId);
  if (acessos.size === 0) return [];
  const escalas = await db
    .select({ id: t.escalas.id, ministerioId: t.escalas.ministerioId, ministerio: t.ministerios.nome })
    .from(t.escalas)
    .innerJoin(t.ministerios, eq(t.ministerios.id, t.escalas.ministerioId))
    .where(and(eq(t.escalas.igrejaId, ator.igrejaId), eq(t.escalas.eventoId, eventoId)))
    .orderBy(asc(t.ministerios.nome));
  const contagem = await contagemPorEscala(db, ator.igrejaId, escalas.map((e) => e.id));
  return escalas.flatMap((e) => {
    const acesso = acessos.get(e.ministerioId);
    const musicas = contagem.get(e.id) ?? 0;
    return acesso && (acesso.lider || musicas > 0)
      ? [{ ministerioId: e.ministerioId, ministerio: e.ministerio, musicas, lider: acesso.lider }]
      : [];
  });
}

/**
 * Link de repertório do card da agenda, por escala do voluntário. Escala com música = a dela. Sem música =
 * o primeiro repertório com música de outra escala **publicada** do mesmo evento (por nome do ministério);
 * senão o da própria escala se o ator a lidera. Uma consulta a mais para todos os eventos.
 */
export async function repertorioDoCard(db: AnyDb, ator: Ator, escalaIds: number[]) {
  const proprios = await linksDeRepertorio(db, ator, escalaIds);
  const card = new Map<number, { eventoId: number; ministerioId: number; ministerio: string; musicas: number }>();
  if (escalaIds.length === 0) return card;

  const minhas = await db
    .select({ id: t.escalas.id, eventoId: t.escalas.eventoId, ministerioId: t.escalas.ministerioId, ministerio: t.ministerios.nome })
    .from(t.escalas)
    .innerJoin(t.ministerios, eq(t.ministerios.id, t.escalas.ministerioId))
    .where(and(eq(t.escalas.igrejaId, ator.igrejaId), inArray(t.escalas.id, escalaIds)));
  const semMusica = minhas.filter((e) => (proprios.get(e.id)?.musicas ?? 0) === 0);
  const outras = semMusica.length
    ? await db
        .select({
          eventoId: t.escalas.eventoId,
          ministerioId: t.escalas.ministerioId,
          ministerio: t.ministerios.nome,
          musicas: sql<number>`count(${repertorioItens.id})::int`,
        })
        .from(t.escalas)
        .innerJoin(t.ministerios, eq(t.ministerios.id, t.escalas.ministerioId))
        .innerJoin(repertorioItens, eq(repertorioItens.escalaId, t.escalas.id))
        .where(
          and(
            eq(t.escalas.igrejaId, ator.igrejaId),
            eq(t.escalas.status, "publicada"),
            inArray(t.escalas.eventoId, [...new Set(semMusica.map((e) => e.eventoId))]),
          ),
        )
        .groupBy(t.escalas.eventoId, t.escalas.ministerioId, t.ministerios.nome)
        .orderBy(asc(t.ministerios.nome))
    : [];

  for (const e of minhas) {
    const proprio = proprios.get(e.id);
    if (proprio && proprio.musicas > 0) {
      card.set(e.id, { eventoId: e.eventoId, ministerioId: e.ministerioId, ministerio: e.ministerio, musicas: proprio.musicas });
      continue;
    }
    const outro = outras.find((o) => o.eventoId === e.eventoId && o.ministerioId !== e.ministerioId);
    if (outro) card.set(e.id, { eventoId: outro.eventoId, ministerioId: outro.ministerioId, ministerio: outro.ministerio, musicas: outro.musicas });
    else if (proprio) card.set(e.id, { eventoId: e.eventoId, ministerioId: e.ministerioId, ministerio: e.ministerio, musicas: 0 });
  }
  return card;
}
