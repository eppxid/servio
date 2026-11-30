import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { musicasLinks, repertorioItens } from "@/db/schema-repertorio";
import type { AnyDb } from "@/lib/auth-core";
import { ErroAcesso, type Ator } from "@/lib/ministerios/nucleo";
import {
  editarNaBiblioteca,
  excluirDaBiblioteca,
  incluirNaBiblioteca,
  listarBiblioteca,
  musicaDaBiblioteca,
} from "@/lib/repertorio/biblioteca";
import { ErroRepertorio, incluirMusica, listarRepertorio } from "@/lib/repertorio/nucleo";

let db: AnyDb;
let igrejaId: number;
let eventoId: number;
let ministerioId: number;
let outroMinisterio: number;
let lider: Ator;
let liderOutro: Ator;
let voluntario: Ator;
let admin: Ator;
let outraIgreja: Ator;

async function usuario(igreja: number, email: string, papelGlobal: Ator["papelGlobal"] = "voluntario") {
  const [u] = await db
    .insert(schema.usuarios)
    .values({ igrejaId: igreja, nome: email.split("@")[0], email, senhaHash: "x", papelGlobal })
    .returning();
  return { id: u.id, igrejaId: igreja, papelGlobal } as Ator;
}

beforeAll(async () => {
  const pg = drizzle(new PGlite(), { schema });
  await migrate(pg, { migrationsFolder: "./drizzle" });
  db = pg as unknown as AnyDb;
  [{ id: igrejaId }] = await db.insert(schema.igrejas).values({ nome: "A" }).returning();
  const [{ id: igrejaB }] = await db.insert(schema.igrejas).values({ nome: "B" }).returning();
  lider = await usuario(igrejaId, "lider@x.com");
  liderOutro = await usuario(igrejaId, "lider2@x.com");
  voluntario = await usuario(igrejaId, "vol@x.com");
  admin = await usuario(igrejaId, "admin@x.com", "admin");
  outraIgreja = await usuario(igrejaB, "b@x.com", "admin");
  const [louvor] = await db.insert(schema.ministerios).values({ igrejaId, nome: "Louvor" }).returning();
  const [midia] = await db.insert(schema.ministerios).values({ igrejaId, nome: "Mídia" }).returning();
  ministerioId = louvor.id;
  outroMinisterio = midia.id;
  await db.insert(schema.membrosMinisterio).values([
    { igrejaId, usuarioId: lider.id, ministerioId, papel: "lider", status: "aprovado" },
    { igrejaId, usuarioId: liderOutro.id, ministerioId: midia.id, papel: "lider", status: "aprovado" },
    { igrejaId, usuarioId: voluntario.id, ministerioId, papel: "voluntario", status: "aprovado" },
  ]);
  const [ev] = await db
    .insert(schema.eventos)
    .values({ igrejaId, titulo: "Culto", inicio: new Date("2026-12-06T22:00:00Z") })
    .returning();
  eventoId = ev.id;
  await db.insert(schema.escalas).values({ igrejaId, eventoId, ministerioId, status: "publicada" });
}, 60_000);

const titulos = async (busca?: string) => (await listarBiblioteca(db, lider, ministerioId, busca)).map((m) => m.titulo);
const YT = { provedor: "youtube", url: "https://youtu.be/dQw4w9WgXcQ" };
const SP = { provedor: "spotify", url: "https://open.spotify.com/track/abc" };

describe("biblioteca de músicas", () => {
  let bondade: number;

  it("líder inclui, lista por título e busca sem acento em título e artista", async () => {
    bondade = await incluirNaBiblioteca(db, lider, ministerioId, {
      titulo: "  Bondade de Deus ",
      artista: "Isaías Saad",
      tom: "A",
      bpm: " 68 ",
      observacao: "começa suave",
      links: [YT, SP],
    });
    await incluirNaBiblioteca(db, admin, ministerioId, { titulo: "Águas", artista: "" });
    await incluirNaBiblioteca(db, lider, ministerioId, { titulo: "Coração" });
    expect(await titulos()).toEqual(["Águas", "Bondade de Deus", "Coração"]);
    expect(await titulos("agua")).toEqual(["Águas"]);
    expect(await titulos("CORACAO")).toEqual(["Coração"]);
    expect(await titulos(" isaias ")).toEqual(["Bondade de Deus"]);
    expect(await titulos("nada disso")).toEqual([]);
    const m = await musicaDaBiblioteca(db, lider, ministerioId, bondade);
    expect(m).toMatchObject({ titulo: "Bondade de Deus", artista: "Isaías Saad", tom: "A", bpm: 68 });
    expect(m.links.map((l) => l.provedor)).toEqual(["spotify", "youtube"]);
  });

  it("recusa a mesma música com outra caixa de letra, com e sem artista, ao incluir e ao editar", async () => {
    const repetida = "Esta música já está na biblioteca";
    await expect(
      incluirNaBiblioteca(db, lider, ministerioId, { titulo: "BONDADE DE DEUS", artista: "ISAÍAS SAAD" }),
    ).rejects.toThrow(repetida);
    await expect(incluirNaBiblioteca(db, lider, ministerioId, { titulo: "ÁGUAS" })).rejects.toThrow(repetida);
    const aguas = (await listarBiblioteca(db, lider, ministerioId, "aguas"))[0];
    await expect(
      editarNaBiblioteca(db, lider, ministerioId, aguas.id, { titulo: "coração", links: [SP] }),
    ).rejects.toThrow(repetida);
    expect(await titulos()).toEqual(["Águas", "Bondade de Deus", "Coração"]);
    expect((await musicaDaBiblioteca(db, lider, ministerioId, aguas.id)).links).toEqual([]);
    // O mesmo título em outro ministério é outra música.
    await incluirNaBiblioteca(db, liderOutro, outroMinisterio, { titulo: "Águas" });
  });

  it("valida o BPM: 20 a 300, inteiro; vazio = sem BPM", async () => {
    for (const bpm of ["19", "301", "abc", "72.5", "-30", "1e2"]) {
      await expect(incluirNaBiblioteca(db, lider, ministerioId, { titulo: `BPM ${bpm}`, bpm })).rejects.toBeInstanceOf(
        ErroRepertorio,
      );
    }
    for (const [bpm, esperado] of [["20", 20], ["300", 300], ["", null]] as const) {
      const id = await incluirNaBiblioteca(db, lider, ministerioId, { titulo: `Limite ${bpm}`, bpm });
      expect((await musicaDaBiblioteca(db, lider, ministerioId, id)).bpm).toBe(esperado);
      await excluirDaBiblioteca(db, lider, ministerioId, id);
    }
    await expect(incluirNaBiblioteca(db, lider, ministerioId, { titulo: "   " })).rejects.toBeInstanceOf(ErroRepertorio);
  });

  it("edita os campos e troca os links", async () => {
    await editarNaBiblioteca(db, lider, ministerioId, bondade, {
      titulo: "Bondade de Deus",
      artista: "Isaías Saad",
      tom: "G",
      bpm: "70",
      links: [YT],
    });
    expect(await musicaDaBiblioteca(db, lider, ministerioId, bondade)).toMatchObject({
      tom: "G",
      bpm: 70,
      observacao: null,
      links: [YT],
    });
  });

  it("voluntário, líder de outro ministério e outra igreja recebem ErroAcesso", async () => {
    for (const ator of [voluntario, liderOutro, outraIgreja]) {
      const chamadas = [
        () => listarBiblioteca(db, ator, ministerioId),
        () => musicaDaBiblioteca(db, ator, ministerioId, bondade),
        () => incluirNaBiblioteca(db, ator, ministerioId, { titulo: "X" }),
        () => editarNaBiblioteca(db, ator, ministerioId, bondade, { titulo: "X" }),
        () => excluirDaBiblioteca(db, ator, ministerioId, bondade),
      ];
      for (const chamar of chamadas) await expect(chamar()).rejects.toBeInstanceOf(ErroAcesso);
    }
    // Id de outro ministério com o ministério do próprio ator.
    await expect(editarNaBiblioteca(db, liderOutro, outroMinisterio, bondade, { titulo: "X" })).rejects.toBeInstanceOf(ErroAcesso);
    await expect(excluirDaBiblioteca(db, liderOutro, outroMinisterio, bondade)).rejects.toBeInstanceOf(ErroAcesso);
    expect(await titulos()).toContain("Bondade de Deus");
  });

  it("ministério arquivado não tem biblioteca, nem para o admin", async () => {
    const [velho] = await db
      .insert(schema.ministerios)
      .values({ igrejaId, nome: "Velho", arquivadoEm: new Date() })
      .returning();
    await expect(listarBiblioteca(db, admin, velho.id)).rejects.toBeInstanceOf(ErroAcesso);
  });

  it("excluir apaga os links e mantém o item do culto com musica_id null", async () => {
    await incluirMusica(db, lider, eventoId, ministerioId, { titulo: "x", musicaId: bondade });
    await excluirDaBiblioteca(db, lider, ministerioId, bondade);
    expect(await db.select().from(musicasLinks).where(eq(musicasLinks.musicaId, bondade))).toEqual([]);
    const itens = await db.select().from(repertorioItens);
    expect(itens.map((i) => [i.titulo, i.musicaId])).toEqual([["Bondade de Deus", null]]);
    expect((await listarRepertorio(db, lider, eventoId, ministerioId)).itens[0]).toMatchObject({ bpm: null });
    expect((await listarRepertorio(db, lider, eventoId, ministerioId)).itens[0].links).toEqual([YT]);
    await expect(musicaDaBiblioteca(db, lider, ministerioId, bondade)).rejects.toThrow("Música não encontrada");
  });
});
