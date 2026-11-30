import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import * as t from "@/db/schema";
import { musicas, musicasLinks } from "@/db/schema-repertorio";
import type { AnyDb } from "@/lib/auth-core";
import { ministeriosLiderados } from "@/lib/escala/nucleo";
import { ErroAcesso, type Ator } from "@/lib/ministerios/nucleo";
import { PROVEDORES } from "./links";
import { ErroRepertorio, limpar, semAcento, type DadosMusica, type LinkMusica } from "./validacao";

export type DadosBiblioteca = Pick<DadosMusica, "titulo" | "artista" | "tom" | "links" | "observacao"> & {
  /** Texto do formulário; vazio = sem BPM. */
  bpm?: string;
};

const REPETIDA = "Esta música já está na biblioteca";

/** Biblioteca: só admin ou líder do ministério, que precisa ser da igreja do ator e não estar arquivado. */
async function exigirBiblioteca(db: AnyDb, ator: Ator, ministerioId: number) {
  const [m] = await db
    .select({ id: t.ministerios.id })
    .from(t.ministerios)
    .where(
      and(
        eq(t.ministerios.id, ministerioId),
        eq(t.ministerios.igrejaId, ator.igrejaId),
        isNull(t.ministerios.arquivadoEm),
      ),
    )
    .limit(1);
  const pode = m && (ator.papelGlobal === "admin" || (await ministeriosLiderados(db, ator)).some((x) => x.id === m.id));
  if (!pode) throw new ErroAcesso();
}

function lerBpm(texto: string | undefined) {
  const v = texto?.trim() ?? "";
  if (!v) return null;
  const n = Number(v);
  if (!/^\d+$/.test(v) || n < 20 || n > 300) throw new ErroRepertorio("O BPM é um número inteiro de 20 a 300");
  return n;
}

/** Links de várias músicas numa consulta só, na ordem de exibição de `PROVEDORES`. */
async function linksDasMusicas(db: AnyDb, igrejaId: number, ids: number[]) {
  const mapa = new Map<number, LinkMusica[]>();
  if (ids.length === 0) return mapa;
  const linhas = await db
    .select({ musicaId: musicasLinks.musicaId, provedor: musicasLinks.provedor, url: musicasLinks.url })
    .from(musicasLinks)
    .where(and(eq(musicasLinks.igrejaId, igrejaId), inArray(musicasLinks.musicaId, ids)));
  for (const l of linhas) mapa.set(l.musicaId, [...(mapa.get(l.musicaId) ?? []), { provedor: l.provedor, url: l.url }]);
  for (const lista of mapa.values()) lista.sort((a, b) => PROVEDORES.indexOf(a.provedor) - PROVEDORES.indexOf(b.provedor));
  return mapa;
}

async function gravarLinks(db: AnyDb, igrejaId: number, musicaId: number, links: LinkMusica[]) {
  if (links.length === 0) return;
  await db
    .insert(musicasLinks)
    .values(links.map((l, i) => ({ igrejaId, musicaId, provedor: l.provedor, url: l.url, ordem: i + 1 })));
}

/** Violação do índice único (título + artista) vira mensagem; o driver pode embrulhar o erro em `cause`. */
async function semRepetir<T>(fn: () => Promise<T>) {
  try {
    return await fn();
  } catch (erro) {
    const e = erro as { code?: string; cause?: { code?: string } };
    if (e.code === "23505" || e.cause?.code === "23505") throw new ErroRepertorio(REPETIDA);
    throw erro;
  }
}

/** Músicas do ministério, por título. A busca ignora acento e caixa, em título e artista. */
export async function listarBiblioteca(db: AnyDb, ator: Ator, ministerioId: number, busca?: string) {
  await exigirBiblioteca(db, ator, ministerioId);
  const todas = await db
    .select()
    .from(musicas)
    .where(and(eq(musicas.igrejaId, ator.igrejaId), eq(musicas.ministerioId, ministerioId)));
  const q = semAcento(busca?.trim() ?? "");
  const achadas = todas
    .filter((m) => !q || semAcento(m.titulo).includes(q) || semAcento(m.artista ?? "").includes(q))
    .sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR") || a.id - b.id);
  const links = await linksDasMusicas(db, ator.igrejaId, achadas.map((m) => m.id));
  return achadas.map((m) => ({ ...m, links: links.get(m.id) ?? [] }));
}

/** Uma música com links. Id inexistente = `ErroRepertorio`; de outro ministério ou igreja = `ErroAcesso`. */
export async function musicaDaBiblioteca(db: AnyDb, ator: Ator, ministerioId: number, musicaId: number) {
  await exigirBiblioteca(db, ator, ministerioId);
  const [m] = await db.select().from(musicas).where(eq(musicas.id, musicaId)).limit(1);
  if (!m) throw new ErroRepertorio("Música não encontrada");
  if (m.igrejaId !== ator.igrejaId || m.ministerioId !== ministerioId) throw new ErroAcesso();
  const links = await linksDasMusicas(db, ator.igrejaId, [m.id]);
  return { ...m, links: links.get(m.id) ?? [] };
}

export async function incluirNaBiblioteca(db: AnyDb, ator: Ator, ministerioId: number, dados: DadosBiblioteca) {
  await exigirBiblioteca(db, ator, ministerioId);
  const { item, links } = limpar(dados);
  const bpm = lerBpm(dados.bpm);
  return semRepetir(() =>
    db.transaction(async (tx) => {
      const [nova] = await tx
        .insert(musicas)
        .values({ igrejaId: ator.igrejaId, ministerioId, criadoPor: ator.id, ...item, bpm })
        .returning({ id: musicas.id });
      await gravarLinks(tx, ator.igrejaId, nova.id, links);
      return nova.id;
    }),
  );
}

/**
 * Cria a música ou devolve a que já tem o mesmo título e artista, sem alterá-la. Usada na inclusão no
 * culto: `db` é a transação do item e `dados` já passou por `limpar`.
 */
export async function acharOuCriarNaBiblioteca(
  db: AnyDb,
  ator: Ator,
  ministerioId: number,
  item: ReturnType<typeof limpar>["item"],
  links: LinkMusica[],
) {
  await exigirBiblioteca(db, ator, ministerioId);
  const [nova] = await db
    .insert(musicas)
    .values({ igrejaId: ator.igrejaId, ministerioId, criadoPor: ator.id, ...item })
    .onConflictDoNothing()
    .returning({ id: musicas.id });
  if (nova) {
    await gravarLinks(db, ator.igrejaId, nova.id, links);
    return nova.id;
  }
  const [existente] = await db
    .select({ id: musicas.id })
    .from(musicas)
    .where(
      and(
        eq(musicas.igrejaId, ator.igrejaId),
        eq(musicas.ministerioId, ministerioId),
        sql`lower(${musicas.titulo}) = lower(${item.titulo})`,
        sql`lower(coalesce(${musicas.artista}, '')) = lower(${item.artista ?? ""})`,
      ),
    )
    .limit(1);
  return existente?.id ?? null;
}

export async function editarNaBiblioteca(
  db: AnyDb,
  ator: Ator,
  ministerioId: number,
  musicaId: number,
  dados: DadosBiblioteca,
) {
  await musicaDaBiblioteca(db, ator, ministerioId, musicaId);
  const { item, links } = limpar(dados);
  const bpm = lerBpm(dados.bpm);
  await semRepetir(() =>
    db.transaction(async (tx) => {
      await tx.update(musicas).set({ ...item, bpm }).where(eq(musicas.id, musicaId));
      await tx.delete(musicasLinks).where(eq(musicasLinks.musicaId, musicaId));
      await gravarLinks(tx, ator.igrejaId, musicaId, links);
    }),
  );
}

/** Os itens de culto ficam como estão: só perdem a ligação (`musica_id` null). */
export async function excluirDaBiblioteca(db: AnyDb, ator: Ator, ministerioId: number, musicaId: number) {
  await musicaDaBiblioteca(db, ator, ministerioId, musicaId);
  await db.delete(musicas).where(eq(musicas.id, musicaId));
}
