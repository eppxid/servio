import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const PASTA = "./drizzle";
const comandos = (arquivo: string) =>
  readFileSync(`${PASTA}/${arquivo}`, "utf8").split("--> statement-breakpoint").map((c) => c.trim()).filter(Boolean);

describe("migration 0012: links do repertório", () => {
  let pg: PGlite;

  beforeAll(async () => {
    pg = new PGlite();
    const journal = JSON.parse(readFileSync(`${PASTA}/meta/_journal.json`, "utf8")) as { entries: { tag: string }[] };
    const tags = journal.entries.map((e) => e.tag);
    const i0012 = tags.indexOf("0012_repertorio_links");
    expect(i0012).toBeGreaterThan(0);
    for (const tag of tags.slice(0, i0012)) for (const c of comandos(`${tag}.sql`)) await pg.exec(c);

    await pg.exec(`INSERT INTO igrejas (nome) VALUES ('A')`);
    await pg.exec(`INSERT INTO eventos (igreja_id, titulo, inicio) VALUES (1, 'Culto', now())`);
    await pg.exec(`INSERT INTO ministerios (igreja_id, nome) VALUES (1, 'Louvor')`);
    await pg.exec(`INSERT INTO escalas (igreja_id, evento_id, ministerio_id) VALUES (1, 1, 1)`);
    await pg.exec(`INSERT INTO repertorio_itens (igreja_id, escala_id, ordem, titulo, link_spotify, link_deezer, link_cifra) VALUES
      (1, 1, 1, 'Completa', 'https://open.spotify.com/track/a', 'https://www.deezer.com/track/1', 'https://www.cifraclub.com.br/a/b/'),
      (1, 1, 2, 'So cifra', NULL, '', 'https://www.cifraclub.com.br/c/d/'),
      (1, 1, 3, 'Sem links', NULL, NULL, '')`);
    for (const c of comandos(`${tags[i0012]}.sql`)) await pg.exec(c);
  }, 60_000);

  it("copia os links existentes e ignora nulos e vazios", async () => {
    const r = await pg.query<{ item_id: number; provedor: string; ordem: number; igreja_id: number }>(
      `SELECT item_id, provedor, ordem, igreja_id FROM repertorio_links ORDER BY item_id, ordem`,
    );
    expect(r.rows.map((l) => [l.item_id, l.provedor, l.ordem, l.igreja_id])).toEqual([
      [1, "spotify", 1, 1],
      [1, "deezer", 2, 1],
      [1, "cifra", 3, 1],
      [2, "cifra", 3, 1],
    ]);
  }, 60_000);

  it("remove as colunas antigas e passa a apagar o repertório junto com a escala", async () => {
    const col = await pg.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'repertorio_itens' AND column_name LIKE 'link\\_%'`,
    );
    expect(col.rows).toEqual([]);
    await pg.exec(`DELETE FROM escalas WHERE id = 1`);
    expect((await pg.query(`SELECT 1 FROM repertorio_itens`)).rows).toEqual([]);
    expect((await pg.query(`SELECT 1 FROM repertorio_links`)).rows).toEqual([]);
  }, 60_000);
});
