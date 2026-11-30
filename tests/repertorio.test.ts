import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { repertorioItens, repertorioLinks } from "@/db/schema-repertorio";
import { excluirTipo } from "@/lib/tipos/nucleo";
import type { AnyDb } from "@/lib/auth-core";
import { ErroAcesso, type Ator } from "@/lib/ministerios/nucleo";
import { idFaixaDeezer, idFaixaSpotify, idVideoYoutube, urlBusca, urlEmbed, validarLink } from "@/lib/repertorio/links";
import {
  copiarRepertorio,
  ErroRepertorio,
  editarMusica,
  excluirMusica,
  incluirMusica,
  linksDoEvento,
  linksDoFormulario,
  listarRepertorio,
  moverMusica,
  repertorioDoCard,
} from "@/lib/repertorio/nucleo";
import { excluirDaBiblioteca, incluirNaBiblioteca, listarBiblioteca } from "@/lib/repertorio/biblioteca";

describe("links do repertório", () => {
  it("recusa domínio fora da lista e protocolo inseguro", () => {
    expect(validarLink("spotify", "https://evil.com/track/1").ok).toBe(false);
    expect(validarLink("spotify", "https://open.spotify.com.evil.com/track/1").ok).toBe(false);
    expect(validarLink("spotify", "http://open.spotify.com/track/1").ok).toBe(false);
    expect(validarLink("deezer", "https://open.spotify.com/track/1").ok).toBe(false);
    expect(validarLink("cifra", "javascript:alert(1)").ok).toBe(false);
    expect(validarLink("cifra", "https://user:x@www.cifraclub.com.br/a/b/").ok).toBe(false);
  });

  it("aceita os domínios permitidos e vazio", () => {
    expect(validarLink("spotify", "https://open.spotify.com/track/abc123").ok).toBe(true);
    expect(validarLink("deezer", "https://link.deezer.com/s/abc").ok).toBe(true);
    expect(validarLink("deezer", "https://www.deezer.com/br/track/42").ok).toBe(true);
    expect(validarLink("cifra", "https://www.cifraclub.com.br/hillsong/oceanos/").ok).toBe(true);
    expect(validarLink("cifra", "  ")).toEqual({ ok: true, url: null });
  });

  it("extrai o id da faixa do Spotify e do Deezer", () => {
    expect(idFaixaSpotify("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=x")).toBe("4uLU6hMCjMI75M1A2tKUQC");
    expect(idFaixaSpotify("https://open.spotify.com/intl-pt/track/4uLU6hMCjMI75M1A2tKUQC")).toBe("4uLU6hMCjMI75M1A2tKUQC");
    expect(idFaixaSpotify("https://open.spotify.com/album/abc")).toBeNull();
    expect(idFaixaSpotify("https://evil.com/track/abc")).toBeNull();
    expect(idFaixaDeezer("https://www.deezer.com/br/track/3135556")).toBe("3135556");
    expect(idFaixaDeezer("https://www.deezer.com/track/3135556")).toBe("3135556");
    expect(idFaixaDeezer("https://link.deezer.com/s/abc")).toBeNull();
    expect(idFaixaDeezer("https://www.deezer.com/br/album/1")).toBeNull();
    expect(urlEmbed("spotify", "https://open.spotify.com/track/abc")).toBe("https://open.spotify.com/embed/track/abc");
    expect(urlEmbed("deezer", "https://www.deezer.com/track/9")).toBe("https://widget.deezer.com/widget/auto/track/9");
  });

  it("aceita YouTube e monta o embed para watch, youtu.be e shorts", () => {
    expect(validarLink("youtube", "https://www.youtube.com/watch?v=dQw4w9WgXcQ").ok).toBe(true);
    expect(validarLink("youtube", "https://youtu.be/dQw4w9WgXcQ").ok).toBe(true);
    expect(validarLink("youtube", "https://music.youtube.com/watch?v=dQw4w9WgXcQ").ok).toBe(true);
    expect(validarLink("youtube", "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ").ok).toBe(false);
    const embed = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ";
    expect(urlEmbed("youtube", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toBe(embed);
    expect(urlEmbed("youtube", "https://youtu.be/dQw4w9WgXcQ?si=x")).toBe(embed);
    expect(urlEmbed("youtube", "https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe(embed);
    expect(urlEmbed("youtube", "https://www.youtube.com/watch?v=curto")).toBeNull();
    expect(urlEmbed("youtube", "https://www.youtube.com/playlist?list=abc")).toBeNull();
    expect(urlEmbed("youtube", "https://evil.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(urlEmbed("youtube", "não é url")).toBeNull();
    expect(idVideoYoutube(null)).toBeNull();
  });

  it("monta a URL de busca", () => {
    expect(urlBusca("spotify", "Oceanos", "Hillsong")).toBe("https://open.spotify.com/search/Oceanos%20Hillsong");
    expect(urlBusca("deezer", "Oceanos", null)).toBe("https://www.deezer.com/search/Oceanos");
    expect(urlBusca("cifra", "Oceanos", "Hillsong")).toBe("https://www.cifraclub.com.br/?q=Oceanos+Hillsong");
    expect(urlBusca("youtube", "Oceanos", "Hillsong")).toBe("https://www.youtube.com/results?search_query=Oceanos%20Hillsong");
  });
});

let db: AnyDb;
let igrejaId: number;
let eventoId: number;
let eventoAnterior: number;
let ministerioId: number;
let escalado: Ator;
let foraDaEscala: Ator;
let lider: Ator;
let liderOutro: Ator;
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
  escalado = await usuario(igrejaId, "escalado@x.com");
  foraDaEscala = await usuario(igrejaId, "fora@x.com");
  lider = await usuario(igrejaId, "lider@x.com");
  liderOutro = await usuario(igrejaId, "lider2@x.com");
  admin = await usuario(igrejaId, "admin@x.com", "admin");
  outraIgreja = await usuario(igrejaB, "b@x.com", "admin");

  const [louvor] = await db.insert(schema.ministerios).values({ igrejaId, nome: "Louvor" }).returning();
  const [midia] = await db.insert(schema.ministerios).values({ igrejaId, nome: "Mídia" }).returning();
  ministerioId = louvor.id;
  const [vocal] = await db.insert(schema.funcoes).values({ igrejaId, ministerioId, nome: "Vocal" }).returning();
  await db.insert(schema.membrosMinisterio).values([
    { igrejaId, usuarioId: lider.id, ministerioId, papel: "lider", status: "aprovado" },
    { igrejaId, usuarioId: liderOutro.id, ministerioId: midia.id, papel: "lider", status: "aprovado" },
  ]);
  const [ev0] = await db
    .insert(schema.eventos)
    .values({ igrejaId, titulo: "Culto anterior", inicio: new Date("2026-11-29T22:00:00Z") })
    .returning();
  const [ev] = await db
    .insert(schema.eventos)
    .values({ igrejaId, titulo: "Culto", inicio: new Date("2026-12-06T22:00:00Z") })
    .returning();
  eventoAnterior = ev0.id;
  eventoId = ev.id;
  await db.insert(schema.escalas).values({ igrejaId, eventoId: ev0.id, ministerioId, status: "publicada" });
  const [escala] = await db
    .insert(schema.escalas)
    .values({ igrejaId, eventoId, ministerioId, status: "publicada" })
    .returning();
  await db.insert(schema.escalaItens).values({ igrejaId, escalaId: escala.id, funcaoId: vocal.id, usuarioId: escalado.id });
});

describe("repertório do evento", () => {
  it("voluntário fora da escala recebe 403; líder de outro ministério e outra igreja também", async () => {
    await expect(listarRepertorio(db, foraDaEscala, eventoId, ministerioId)).rejects.toBeInstanceOf(ErroAcesso);
    await expect(listarRepertorio(db, liderOutro, eventoId, ministerioId)).rejects.toBeInstanceOf(ErroAcesso);
    await expect(listarRepertorio(db, outraIgreja, eventoId, ministerioId)).rejects.toBeInstanceOf(ErroAcesso);
    await expect(incluirMusica(db, foraDaEscala, eventoId, ministerioId, { titulo: "X" })).rejects.toBeInstanceOf(ErroAcesso);
  });

  it("escalado só lê; líder e admin editam", async () => {
    await incluirMusica(db, lider, eventoId, ministerioId, {
      titulo: "Oceanos",
      artista: "Hillsong",
      tom: "D",
      links: [{ provedor: "spotify", url: "https://open.spotify.com/track/abc" }],
    });
    await incluirMusica(db, admin, eventoId, ministerioId, { titulo: "Grande é o Senhor" });
    const lido = await listarRepertorio(db, escalado, eventoId, ministerioId);
    expect(lido.lider).toBe(false);
    expect(lido.itens.map((i) => i.titulo)).toEqual(["Oceanos", "Grande é o Senhor"]);
    await expect(incluirMusica(db, escalado, eventoId, ministerioId, { titulo: "Y" })).rejects.toBeInstanceOf(ErroAcesso);
    await expect(moverMusica(db, escalado, eventoId, ministerioId, lido.itens[0].id, "descer")).rejects.toBeInstanceOf(ErroAcesso);
  });

  it("recusa link de domínio fora da lista ao salvar", async () => {
    await expect(
      incluirMusica(db, lider, eventoId, ministerioId, { titulo: "Z", links: [{ provedor: "deezer", url: "https://evil.com/track/1" }] }),
    ).rejects.toBeInstanceOf(ErroRepertorio);
  });

  it("reordena com setas e renumera ao excluir", async () => {
    let { itens } = await listarRepertorio(db, lider, eventoId, ministerioId);
    await moverMusica(db, lider, eventoId, ministerioId, itens[1].id, "subir");
    ({ itens } = await listarRepertorio(db, lider, eventoId, ministerioId));
    expect(itens.map((i) => i.titulo)).toEqual(["Grande é o Senhor", "Oceanos"]);
    await excluirMusica(db, lider, eventoId, ministerioId, itens[0].id);
    ({ itens } = await listarRepertorio(db, lider, eventoId, ministerioId));
    expect(itens.map((i) => [i.titulo, i.ordem])).toEqual([["Oceanos", 1]]);
  });

  it("copia de outro evento do mesmo ministério", async () => {
    await incluirMusica(db, lider, eventoAnterior, ministerioId, { titulo: "Antiga" });
    const n = await copiarRepertorio(db, lider, eventoId, ministerioId, eventoAnterior);
    expect(n).toBe(1);
    const { itens } = await listarRepertorio(db, lider, eventoId, ministerioId);
    expect(itens.map((i) => i.titulo)).toEqual(["Oceanos", "Antiga"]);
    await expect(copiarRepertorio(db, lider, eventoId, ministerioId, eventoId)).rejects.toBeInstanceOf(ErroRepertorio);
  });

  it("link do evento aparece só para quem tem acesso", async () => {
    expect((await linksDoEvento(db, escalado, eventoId)).map((l) => l.ministerio)).toEqual(["Louvor"]);
    expect(await linksDoEvento(db, foraDaEscala, eventoId)).toEqual([]);
  });
});

describe("links dinâmicos do repertório", () => {
  let ev: number;
  const itens = async () => (await listarRepertorio(db, lider, ev, ministerioId)).itens;

  beforeAll(async () => {
    const [e] = await db
      .insert(schema.eventos)
      .values({ igrejaId, titulo: "Culto links", inicio: new Date("2027-03-07T22:00:00Z") })
      .returning();
    ev = e.id;
    await db.insert(schema.escalas).values({ igrejaId, eventoId: ev, ministerioId, status: "rascunho" });
  });

  const SP = { provedor: "spotify", url: "https://open.spotify.com/track/abc" };
  const YT = { provedor: "youtube", url: "https://youtu.be/dQw4w9WgXcQ" };
  const CF = { provedor: "cifra", url: "https://www.cifraclub.com.br/a/b/" };

  it("inclui com Spotify e YouTube, na ordem de exibição, e ignora linha vazia", async () => {
    await incluirMusica(db, lider, ev, ministerioId, {
      titulo: "Dois links",
      links: [YT, { provedor: "deezer", url: "   " }, SP],
    });
    const [i] = await itens();
    expect(i.links.map((l) => l.provedor)).toEqual(["spotify", "youtube"]);
  });

  it("recusa provedor repetido, provedor desconhecido e URL de outro domínio sem gravar nada", async () => {
    const antes = (await itens()).length;
    await expect(
      incluirMusica(db, lider, ev, ministerioId, {
        titulo: "R",
        links: [SP, { provedor: "spotify", url: "https://open.spotify.com/track/x" }],
      }),
    ).rejects.toThrow("Só um link do Spotify por música");
    await expect(
      incluirMusica(db, lider, ev, ministerioId, { titulo: "R", links: [{ provedor: "tidal", url: "https://tidal.com/x" }] }),
    ).rejects.toThrow("Links inválidos");
    await expect(
      incluirMusica(db, lider, ev, ministerioId, {
        titulo: "R",
        links: [{ provedor: "youtube", url: "https://evil.com/watch?v=dQw4w9WgXcQ" }],
      }),
    ).rejects.toBeInstanceOf(ErroRepertorio);
    expect(await itens()).toHaveLength(antes);
  });

  it("campos do formulário com tamanhos diferentes = Links inválidos", () => {
    expect(() => linksDoFormulario(["spotify", "youtube"], ["https://x"])).toThrow("Links inválidos");
    expect(linksDoFormulario(["spotify"], ["u"])).toEqual([{ provedor: "spotify", url: "u" }]);
  });

  it("editar troca os links; erro de validação não apaga os antigos", async () => {
    const [i] = await itens();
    await expect(
      editarMusica(db, lider, ev, ministerioId, i.id, { titulo: "Dois links", links: [{ provedor: "deezer", url: "https://evil.com" }] }),
    ).rejects.toBeInstanceOf(ErroRepertorio);
    expect((await itens())[0].links).toHaveLength(2);
    await editarMusica(db, lider, ev, ministerioId, i.id, { titulo: "Dois links", links: [CF] });
    expect((await itens())[0].links.map((l) => l.provedor)).toEqual(["cifra"]);
  });

  it("copiar repertório copia os links", async () => {
    const [i] = await itens();
    await editarMusica(db, lider, ev, ministerioId, i.id, { titulo: "Dois links", links: [SP, YT] });
    const [e2] = await db
      .insert(schema.eventos)
      .values({ igrejaId, titulo: "Destino", inicio: new Date("2027-03-14T22:00:00Z") })
      .returning();
    await db.insert(schema.escalas).values({ igrejaId, eventoId: e2.id, ministerioId, status: "rascunho" });
    await copiarRepertorio(db, lider, e2.id, ministerioId, ev);
    const copia = await listarRepertorio(db, lider, e2.id, ministerioId);
    expect(copia.itens[0].links.map((l) => [l.provedor, l.url])).toEqual([
      ["spotify", SP.url],
      ["youtube", YT.url],
    ]);
  });

  it("o banco recusa dois links do mesmo provedor na mesma música", async () => {
    const [i] = await itens();
    await expect(
      db.insert(repertorioLinks).values({ igrejaId, itemId: i.id, provedor: "spotify", url: SP.url, ordem: 9 }),
    ).rejects.toThrow();
  });

  it("apagar o tipo de culto com repertório não falha por FK", async () => {
    const [tipo] = await db.insert(schema.recorrencias).values({ igrejaId, diaSemana: 1, horaInicio: "19:00" }).returning();
    const [e] = await db
      .insert(schema.eventos)
      .values({ igrejaId, titulo: "Culto do tipo", inicio: new Date("2099-01-05T22:00:00Z"), recorrenciaId: tipo.id })
      .returning();
    await db.insert(schema.escalas).values({ igrejaId, eventoId: e.id, ministerioId, status: "rascunho" });
    await incluirMusica(db, lider, e.id, ministerioId, { titulo: "Some junto", links: [SP] });
    await excluirTipo(db, admin, tipo.id);
    const sobra = await db.select().from(repertorioItens).where(eq(repertorioItens.titulo, "Some junto"));
    expect(sobra).toEqual([]);
  });
});

describe("repertório compartilhado no culto", () => {
  async function culto(titulo: string, dia: number) {
    const [e] = await db
      .insert(schema.eventos)
      .values({ igrejaId, titulo, inicio: new Date(Date.UTC(2027, 0, dia, 22)) })
      .returning();
    return e.id;
  }
  async function escalaDe(ev: number, ministerio: number, status: "rascunho" | "publicada") {
    const [e] = await db.insert(schema.escalas).values({ igrejaId, eventoId: ev, ministerioId: ministerio, status }).returning();
    return e.id;
  }
  async function ministerio(nome: string, liderDele?: Ator) {
    const [m] = await db.insert(schema.ministerios).values({ igrejaId, nome }).returning();
    const [f] = await db.insert(schema.funcoes).values({ igrejaId, ministerioId: m.id, nome: "Técnico" }).returning();
    if (liderDele) {
      await db.insert(schema.membrosMinisterio).values({ igrejaId, usuarioId: liderDele.id, ministerioId: m.id, papel: "lider", status: "aprovado" });
    }
    return { id: m.id, funcaoId: f.id };
  }
  async function escalar(escalaId: number, funcaoId: number, quem: Ator) {
    await db.insert(schema.escalaItens).values({ igrejaId, escalaId, funcaoId, usuarioId: quem.id });
  }

  it("líder de outro ministério do culto lê em rascunho, mas não edita", async () => {
    const midia = await ministerio("Mídia 2", liderOutro);
    const ev = await culto("Culto rascunho", 3);
    await escalaDe(ev, ministerioId, "rascunho");
    await escalaDe(ev, midia.id, "rascunho");
    await incluirMusica(db, lider, ev, ministerioId, { titulo: "Só do Louvor" });

    const lido = await listarRepertorio(db, liderOutro, ev, ministerioId);
    expect(lido.lider).toBe(false);
    expect(lido.itens.map((i) => i.titulo)).toEqual(["Só do Louvor"]);
    await expect(incluirMusica(db, liderOutro, ev, ministerioId, { titulo: "X" })).rejects.toBeInstanceOf(ErroAcesso);
    expect((await linksDoEvento(db, liderOutro, ev)).map((l) => [l.ministerio, l.lider])).toEqual([["Louvor", false], ["Mídia 2", true]]);
  });

  it("líder de ministério sem escala no culto e voluntário em rascunho recebem 403", async () => {
    const kids = await usuario(igrejaId, "kids@x.com");
    await ministerio("Kids", kids);
    const ev = await culto("Culto sem Kids", 4);
    await escalaDe(ev, ministerioId, "rascunho");
    await expect(listarRepertorio(db, kids, ev, ministerioId)).rejects.toBeInstanceOf(ErroAcesso);
    expect(await linksDoEvento(db, kids, ev)).toEqual([]);
  });

  it("voluntário da Mídia em escala publicada lê o repertório do Louvor", async () => {
    const midia = await ministerio("Mídia 3");
    const vol = await usuario(igrejaId, "midia-vol@x.com");
    const ev = await culto("Culto publicado", 10);
    await escalaDe(ev, ministerioId, "publicada");
    const escalaMidia = await escalaDe(ev, midia.id, "publicada");
    await escalar(escalaMidia, midia.funcaoId, vol);
    await incluirMusica(db, lider, ev, ministerioId, { titulo: "Louvor 1" });
    expect((await listarRepertorio(db, vol, ev, ministerioId)).itens).toHaveLength(1);
  });

  it("card da agenda: sem repertório próprio aponta o do Louvor, só se publicado", async () => {
    const midia = await ministerio("Mídia 4");
    const vol = await usuario(igrejaId, "midia-card@x.com");
    const publicado = await culto("Culto card", 17);
    await escalaDe(publicado, ministerioId, "publicada");
    const escalaMidia = await escalaDe(publicado, midia.id, "publicada");
    await escalar(escalaMidia, midia.funcaoId, vol);
    await incluirMusica(db, lider, publicado, ministerioId, { titulo: "A" });
    await incluirMusica(db, lider, publicado, ministerioId, { titulo: "B" });
    const card = await repertorioDoCard(db, vol, [escalaMidia]);
    expect(card.get(escalaMidia)).toEqual({ eventoId: publicado, ministerioId, ministerio: "Louvor", musicas: 2 });

    const rascunho = await culto("Culto card rascunho", 24);
    await escalaDe(rascunho, ministerioId, "rascunho");
    const escalaMidia2 = await escalaDe(rascunho, midia.id, "publicada");
    await escalar(escalaMidia2, midia.funcaoId, vol);
    await incluirMusica(db, lider, rascunho, ministerioId, { titulo: "C" });
    expect((await repertorioDoCard(db, vol, [escalaMidia2])).has(escalaMidia2)).toBe(false);
  });
});

describe("biblioteca no repertório do culto", () => {
  let ev: number;
  let origem: number;
  const itens = async (evento = ev) => (await listarRepertorio(db, lider, evento, ministerioId)).itens;
  const biblioteca = () => listarBiblioteca(db, lider, ministerioId);
  const SP = { provedor: "spotify", url: "https://open.spotify.com/track/bib" };

  async function culto(titulo: string, dia: number) {
    const [e] = await db
      .insert(schema.eventos)
      .values({ igrejaId, titulo, inicio: new Date(Date.UTC(2027, 4, dia, 22)) })
      .returning();
    await db.insert(schema.escalas).values({ igrejaId, eventoId: e.id, ministerioId, status: "rascunho" });
    return e.id;
  }

  beforeAll(async () => {
    ev = await culto("Culto biblioteca", 2);
    origem = await incluirNaBiblioteca(db, lider, ministerioId, {
      titulo: "Da Casa",
      artista: "Banda",
      tom: "G",
      bpm: "72",
      observacao: "intro no piano",
      links: [SP],
    });
  });

  it("com musicaId copia os campos da biblioteca, ignora o formulário e aceita outro tom", async () => {
    await incluirMusica(db, lider, ev, ministerioId, {
      titulo: "ignorado",
      artista: "ignorado",
      observacao: "ignorada",
      links: [{ provedor: "tidal", url: "https://evil.com" }],
      tom: "A",
      musicaId: origem,
    });
    await incluirMusica(db, lider, ev, ministerioId, { titulo: "", tom: "  ", musicaId: origem });
    const [a, b] = await itens();
    expect(a).toMatchObject({ titulo: "Da Casa", artista: "Banda", tom: "A", observacao: "intro no piano", musicaId: origem, bpm: 72 });
    expect(a.links).toEqual([SP]);
    expect(b.tom).toBe("G");
    expect((await biblioteca()).map((m) => m.tom)).toEqual(["G"]);
  });

  it("musicaId inexistente, de outro ministério ou de outra igreja não grava nada", async () => {
    const antes = (await itens()).length;
    const [midia] = await db.insert(schema.ministerios).values({ igrejaId, nome: "Bib outro" }).returning();
    const alheia = await incluirNaBiblioteca(db, admin, midia.id, { titulo: "Alheia" });
    const [deFora] = await db.insert(schema.ministerios).values({ igrejaId: outraIgreja.igrejaId, nome: "Fora" }).returning();
    const estrangeira = await incluirNaBiblioteca(db, outraIgreja, deFora.id, { titulo: "Estrangeira" });
    for (const musicaId of [alheia, estrangeira]) {
      await expect(incluirMusica(db, admin, ev, ministerioId, { titulo: "x", musicaId })).rejects.toBeInstanceOf(ErroAcesso);
    }
    for (const musicaId of [0, 999999]) {
      await expect(incluirMusica(db, lider, ev, ministerioId, { titulo: "x", musicaId })).rejects.toThrow("Música não encontrada");
    }
    expect(await itens()).toHaveLength(antes);
  });

  it("salvarNaBiblioteca cria uma vez e liga à existente, sem alterar a biblioteca", async () => {
    const dados = { titulo: "Águas Profundas", artista: "Ana", tom: "C", links: [SP], salvarNaBiblioteca: true };
    await incluirMusica(db, lider, ev, ministerioId, dados);
    await incluirMusica(db, lider, ev, ministerioId, { ...dados, titulo: "ÁGUAS PROFUNDAS", artista: "ana", tom: "E", links: [] });
    const achadas = (await biblioteca()).filter((m) => m.artista?.toLowerCase() === "ana");
    expect(achadas).toHaveLength(1);
    expect(achadas[0]).toMatchObject({ titulo: "Águas Profundas", tom: "C", bpm: null, links: [SP] });
    const ligados = (await itens()).filter((i) => i.titulo.toLowerCase() === "águas profundas");
    expect(ligados.map((i) => [i.musicaId, i.tom, i.links.length, i.bpm])).toEqual([
      [achadas[0].id, "C", 1, null],
      [achadas[0].id, "E", 0, null],
    ]);
  });

  it("sem salvarNaBiblioteca não cria música e o BPM fica null", async () => {
    const antes = (await biblioteca()).length;
    await incluirMusica(db, lider, ev, ministerioId, { titulo: "Avulsa" });
    expect(await biblioteca()).toHaveLength(antes);
    expect((await itens()).at(-1)).toMatchObject({ titulo: "Avulsa", musicaId: null, bpm: null });
  });

  it("mudar o tom mantém a ligação; mudar título ou artista zera", async () => {
    const e = await culto("Culto edição", 9);
    await incluirMusica(db, lider, e, ministerioId, { titulo: "x", musicaId: origem });
    const [i] = await itens(e);
    const base = { titulo: i.titulo, artista: i.artista ?? "", tom: "B" };
    await editarMusica(db, lider, e, ministerioId, i.id, base);
    expect((await itens(e))[0]).toMatchObject({ tom: "B", musicaId: origem });
    await editarMusica(db, lider, e, ministerioId, i.id, { ...base, titulo: "DA CASA", artista: "banda" });
    expect((await itens(e))[0]).toMatchObject({ titulo: "DA CASA", musicaId: origem });
    await editarMusica(db, lider, e, ministerioId, i.id, { ...base, titulo: "Outro nome" });
    expect((await itens(e))[0].musicaId).toBeNull();

    await incluirMusica(db, lider, e, ministerioId, { titulo: "x", musicaId: origem });
    const segundo = (await itens(e))[1];
    await editarMusica(db, lider, e, ministerioId, segundo.id, { ...base, artista: "Outra banda" });
    expect((await itens(e))[1].musicaId).toBeNull();
  });

  it("copiar repertório mantém o musica_id; depois de excluir a música a cópia vem sem ligação", async () => {
    const de = await culto("Culto origem", 16);
    const para = await culto("Culto destino", 23);
    const depois = await culto("Culto depois", 30);
    const id = await incluirNaBiblioteca(db, lider, ministerioId, { titulo: "Passageira" });
    await incluirMusica(db, lider, de, ministerioId, { titulo: "x", musicaId: id });
    await copiarRepertorio(db, lider, para, ministerioId, de);
    expect((await itens(para))[0].musicaId).toBe(id);
    await excluirDaBiblioteca(db, lider, ministerioId, id);
    await copiarRepertorio(db, lider, depois, ministerioId, de);
    expect((await itens(depois))[0]).toMatchObject({ titulo: "Passageira", musicaId: null });
  });
});
