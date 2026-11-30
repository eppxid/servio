import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const PASTA = "./drizzle";
const comandos = (arquivo: string) =>
  readFileSync(`${PASTA}/${arquivo}`, "utf8").split("--> statement-breakpoint").map((c) => c.trim()).filter(Boolean);

describe("migration 0014: biblioteca de músicas", () => {
  let pg: PGlite;

  beforeAll(async () => {
    pg = new PGlite();
    const tags = readdirSync(PASTA).filter((f) => f.endsWith(".sql")).sort();
    const i0014 = tags.findIndex((f) => f.startsWith("0014_"));
    expect(i0014).toBeGreaterThan(0);
    for (const f of tags.slice(0, i0014)) for (const c of comandos(f)) await pg.exec(c);

    await pg.exec(`INSERT INTO igrejas (nome) VALUES ('A')`);
    await pg.exec(`INSERT INTO usuarios (igreja_id, nome, email, senha_hash) VALUES
      (1, 'Antigo', 'a@x.com', 'x'), (1, 'Novo', 'n@x.com', 'x')`);
    await pg.exec(`INSERT INTO eventos (igreja_id, titulo, inicio) VALUES (1, 'Culto 1', now()), (1, 'Culto 2', now())`);
    await pg.exec(`INSERT INTO ministerios (igreja_id, nome) VALUES (1, 'Louvor'), (1, 'Jovens')`);
    await pg.exec(`INSERT INTO escalas (igreja_id, evento_id, ministerio_id) VALUES (1, 1, 1), (1, 2, 1), (1, 1, 2)`);
    // Itens: 1 e 2 são a mesma música (caixa e espaços diferentes); o 2 é o mais recente. O 3 não tem artista.
    // O 4 é a mesma música em outro ministério. O 5 repete a 3 depois, sem links: o link vem do 3.
    await pg.exec(`INSERT INTO repertorio_itens (igreja_id, escala_id, ordem, titulo, artista, tom, observacao, criado_por, criado_em) VALUES
      (1, 1, 1, 'Bondade de Deus', 'Isaías Saad', 'A', 'velha', 1, '2026-01-01'),
      (1, 2, 1, 'BONDADE DE DEUS ', 'ISAÍAS SAAD', 'G', 'nova', 2, '2026-02-01'),
      (1, 1, 2, 'Oceanos', NULL, 'D', NULL, 1, '2026-01-01'),
      (1, 3, 1, 'Bondade de Deus', 'Isaías Saad', 'C', NULL, 1, '2026-03-01'),
      (1, 2, 2, 'oceanos', '', 'E', NULL, 2, '2026-04-01')`);
    await pg.exec(`INSERT INTO repertorio_links (igreja_id, item_id, provedor, url, ordem) VALUES
      (1, 1, 'spotify', 'https://open.spotify.com/track/velho', 1),
      (1, 1, 'cifra', 'https://www.cifraclub.com.br/velho/', 2),
      (1, 2, 'youtube', 'https://youtu.be/dQw4w9WgXcQ', 1),
      (1, 3, 'deezer', 'https://www.deezer.com/track/3', 1)`);
    for (const c of comandos(tags[i0014])) await pg.exec(c);
  }, 60_000);

  it("cria uma música por ministério, título e artista, com os dados do item mais recente", async () => {
    const r = await pg.query<Record<string, unknown>>(
      `SELECT id, igreja_id, ministerio_id, titulo, artista, tom, bpm, observacao, criado_por
       FROM musicas ORDER BY ministerio_id, lower(titulo)`,
    );
    expect(r.rows.map((m) => [m.ministerio_id, m.titulo, m.artista, m.tom, m.observacao, m.criado_por, m.bpm])).toEqual([
      [1, "BONDADE DE DEUS", "ISAÍAS SAAD", "G", "nova", 2, null],
      [1, "oceanos", null, "E", null, 2, null],
      [2, "Bondade de Deus", "Isaías Saad", "C", null, 1, null],
    ]);
  }, 60_000);

  it("copia os links do item mais recente que tem link, sem misturar itens", async () => {
    const r = await pg.query<{ ministerio_id: number; titulo: string; provedor: string; url: string; ordem: number }>(
      `SELECT m.ministerio_id, lower(m.titulo) AS titulo, l.provedor, l.url, l.ordem
       FROM musicas_links l JOIN musicas m ON m.id = l.musica_id ORDER BY m.ministerio_id, lower(m.titulo), l.ordem`,
    );
    expect(r.rows.map((l) => [l.ministerio_id, l.titulo, l.provedor, l.url, l.ordem])).toEqual([
      [1, "bondade de deus", "youtube", "https://youtu.be/dQw4w9WgXcQ", 1],
      [1, "oceanos", "deezer", "https://www.deezer.com/track/3", 1],
    ]);
  }, 60_000);

  it("liga todos os itens à música do ministério deles", async () => {
    const r = await pg.query<{ id: number; ministerio_id: number; titulo: string }>(
      `SELECT i.id, m.ministerio_id, lower(m.titulo) AS titulo
       FROM repertorio_itens i LEFT JOIN musicas m ON m.id = i.musica_id ORDER BY i.id`,
    );
    expect(r.rows.map((i) => [i.id, i.ministerio_id, i.titulo])).toEqual([
      [1, 1, "bondade de deus"],
      [2, 1, "bondade de deus"],
      [3, 1, "oceanos"],
      [4, 2, "bondade de deus"],
      [5, 1, "oceanos"],
    ]);
  }, 60_000);
});
