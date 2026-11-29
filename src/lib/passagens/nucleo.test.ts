import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import * as schema from "@/db/schema";
import { cultoPassagens } from "@/db/schema-passagens";
import type { AnyDb } from "@/lib/auth-core";
import { ErroAcesso, type Ator } from "@/lib/ministerios/nucleo";
import * as aviso from "@/lib/notificar";
import {
  contarPassagensPorEvento,
  ErroPassagem,
  excluirPassagem,
  incluirPassagem,
  listarPassagens,
  moverPassagem,
  textoPassagens,
} from "./nucleo";

let db: AnyDb;
let igrejaId: number;
let escalaId: number;
let funcaoId: number;
let eventoId: number;
let escalado: Ator;
let outroEscalado: Ator;
let foraDaEscala: Ator;
let lider: Ator;
let admin: Ator;
let outraIgreja: Ator;

async function usuario(igreja: number, email: string, papelGlobal: Ator["papelGlobal"] = "voluntario") {
  const [u] = await db
    .insert(schema.usuarios)
    .values({ igrejaId: igreja, nome: email.split("@")[0], email, senhaHash: "x", papelGlobal })
    .returning();
  return { id: u.id, igrejaId: igreja, papelGlobal } as Ator;
}

/** Culto com escala publicada e os dois escalados (um deles em duas vagas). */
async function culto() {
  const [ev] = await db
    .insert(schema.eventos)
    .values({ igrejaId, titulo: "Culto", inicio: new Date("2026-12-06T22:00:00Z") })
    .returning();
  const [escala] = await db
    .insert(schema.escalas)
    .values({ igrejaId, eventoId: ev.id, ministerioId: escalaId, status: "publicada" })
    .returning();
  await db.insert(schema.escalaItens).values(
    [escalado, escalado, outroEscalado].map((a) => ({ igrejaId, escalaId: escala.id, funcaoId, usuarioId: a.id })),
  );
  return ev.id;
}

beforeAll(async () => {
  const pg = drizzle(new PGlite(), { schema });
  await migrate(pg, { migrationsFolder: "./drizzle" });
  db = pg as unknown as AnyDb;
  [{ id: igrejaId }] = await db.insert(schema.igrejas).values({ nome: "A" }).returning();
  const [{ id: igrejaB }] = await db.insert(schema.igrejas).values({ nome: "B" }).returning();
  escalado = await usuario(igrejaId, "escalado@x.com");
  outroEscalado = await usuario(igrejaId, "outro@x.com");
  foraDaEscala = await usuario(igrejaId, "fora@x.com");
  lider = await usuario(igrejaId, "lider@x.com");
  admin = await usuario(igrejaId, "admin@x.com", "admin");
  outraIgreja = await usuario(igrejaB, "b@x.com", "admin");
  const [louvor] = await db.insert(schema.ministerios).values({ igrejaId, nome: "Louvor" }).returning();
  const [vocal] = await db.insert(schema.funcoes).values({ igrejaId, ministerioId: louvor.id, nome: "Vocal" }).returning();
  escalaId = louvor.id;
  funcaoId = vocal.id;
  await db
    .insert(schema.membrosMinisterio)
    .values({ igrejaId, usuarioId: lider.id, ministerioId: louvor.id, papel: "lider", status: "aprovado" });
});

let push: MockInstance<typeof aviso.notificarUsuarios>;

beforeEach(async () => {
  push = vi.spyOn(aviso, "notificarUsuarios").mockResolvedValue();
  eventoId = await culto();
});

afterEach(() => vi.restoreAllMocks());

const incluir = (ator: Ator, referencia: string, categoria = "pregacao", versao?: string) =>
  incluirPassagem(db, ator, eventoId, { categoria, referencia, versao });

const todas = async () => (await listarPassagens(db, admin, eventoId)).grupos.flatMap((g) => g.passagens);

describe("passagens do culto", () => {
  it("escalado inclui e lê; a lista segue a ordem das categorias", async () => {
    await incluir(escalado, "Salmos 23", "outros");
    await incluir(escalado, "Lucas 21:1-3", "pregacao");
    await incluir(lider, "Jo 3:16", "leitura");
    await incluir(admin, "1 crônicas 29:14 nvi", "dizimos_ofertas");
    const r = await listarPassagens(db, outroEscalado, eventoId);
    expect(r.lider).toBe(false);
    expect(r.grupos.map((g) => g.nome)).toEqual(["Dízimos e ofertas", "Pregação", "Leitura", "Outros"]);
    expect(r.grupos[0].passagens[0]).toMatchObject({ livro: "1 Crônicas", capitulo: 29, versiculos: "14", versao: "NVI" });
  });

  it("versão do campo vence a do texto; sem campo, vale a do texto", async () => {
    await incluir(escalado, "Jo 3:16 ARA");
    await incluir(escalado, "Lucas 21:1 ARA", "pregacao", "NVI");
    await incluir(escalado, "Salmos 23", "pregacao", "");
    expect((await todas()).map((p) => p.versao)).toEqual(["ARA", "NVI", null]);
    await expect(incluir(escalado, "Rute 1", "pregacao", "XYZ")).rejects.toThrow("Versão inválida");
  });

  it("quem não tem acesso ao chat do culto recebe ErroAcesso", async () => {
    await incluir(escalado, "Salmos 23");
    const [{ id }] = await todas();
    for (const a of [foraDaEscala, outraIgreja]) {
      await expect(listarPassagens(db, a, eventoId)).rejects.toBeInstanceOf(ErroAcesso);
      await expect(incluir(a, "Salmos 1")).rejects.toBeInstanceOf(ErroAcesso);
      await expect(excluirPassagem(db, a, eventoId, id)).rejects.toBeInstanceOf(ErroAcesso);
      await expect(moverPassagem(db, a, eventoId, id, "subir")).rejects.toBeInstanceOf(ErroAcesso);
    }
  });

  it("categoria inválida e referência ilegível dão erro", async () => {
    await expect(incluir(escalado, "Salmos 23", "louvor")).rejects.toThrow("Categoria inválida");
    await expect(incluir(escalado, "abc")).rejects.toThrow("Não reconheci a passagem. Ex.: Lucas 21:1-3");
  });

  it("recusa duplicata na mesma categoria, mas aceita em outra", async () => {
    await incluir(escalado, "Lucas 21:1-3 NVI");
    await expect(incluir(outroEscalado, "lc 21.1-3 nvi")).rejects.toThrow("Essa passagem já está na lista");
    await incluir(escalado, "Lucas 21:1-3 NVI", "leitura");
    await incluir(escalado, "Lucas 21:1-3 ARA");
    expect(await todas()).toHaveLength(3);
  });

  it("limita a 30 por culto", async () => {
    for (let i = 1; i <= 30; i++) await incluir(escalado, `Salmos ${i}`, i % 2 ? "pregacao" : "leitura");
    await expect(incluir(escalado, "Salmos 31", "outros")).rejects.toThrow("Limite de 30 passagens por culto");
  });

  it("voluntário não exclui nem move a de outro; autor, líder e admin excluem", async () => {
    for (const n of [1, 2, 3]) await incluir(escalado, `Salmos ${n}`);
    const [a, b, c] = (await todas()).map((p) => p.id);
    await expect(excluirPassagem(db, outroEscalado, eventoId, a)).rejects.toBeInstanceOf(ErroAcesso);
    await expect(moverPassagem(db, outroEscalado, eventoId, a, "descer")).rejects.toBeInstanceOf(ErroAcesso);
    await excluirPassagem(db, escalado, eventoId, a);
    await excluirPassagem(db, lider, eventoId, b);
    await excluirPassagem(db, admin, eventoId, c);
    expect(await todas()).toEqual([]);
  });

  it("sem autor, só admin ou líder excluem", async () => {
    await incluir(escalado, "Salmos 1");
    const [{ id }] = await todas();
    await db.update(cultoPassagens).set({ criadoPor: null }).where(eq(cultoPassagens.id, id));
    await expect(excluirPassagem(db, escalado, eventoId, id)).rejects.toBeInstanceOf(ErroAcesso);
    await excluirPassagem(db, lider, eventoId, id);
  });

  it("não alcança passagem de outro culto", async () => {
    await incluir(escalado, "Salmos 1");
    const [{ id }] = await todas();
    const outro = await culto();
    await expect(excluirPassagem(db, admin, outro, id)).rejects.toBeInstanceOf(ErroPassagem);
    await expect(moverPassagem(db, admin, outro, id, "subir")).rejects.toBeInstanceOf(ErroPassagem);
    expect(await todas()).toHaveLength(1);
  });

  it("move dentro da categoria; na ponta não faz nada", async () => {
    await incluir(escalado, "Salmos 1");
    await incluir(escalado, "Salmos 50", "leitura");
    await incluir(escalado, "Salmos 2");
    await incluir(escalado, "Salmos 3");
    const pregacao = async () =>
      (await listarPassagens(db, admin, eventoId)).grupos[0].passagens.map((p) => p.capitulo);
    const id = async (cap: number) => (await todas()).find((p) => p.capitulo === cap)!.id;
    await moverPassagem(db, escalado, eventoId, await id(1), "subir");
    await moverPassagem(db, escalado, eventoId, await id(3), "descer");
    expect(await pregacao()).toEqual([1, 2, 3]);
    await moverPassagem(db, escalado, eventoId, await id(3), "subir");
    expect(await pregacao()).toEqual([1, 3, 2]);
    await moverPassagem(db, lider, eventoId, await id(1), "descer");
    expect(await pregacao()).toEqual([3, 1, 2]);
  });

  it("avisa os escalados uma vez cada, menos o autor", async () => {
    await incluir(escalado, "lc 21.1-3 nvi");
    expect(push).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith(igrejaId, [outroEscalado.id], {
      titulo: "Culto",
      corpo: "Passagem nova: Lucas 21:1-3 (NVI)",
      url: `/culto/${eventoId}/passagens`,
    });
  });

  it("falha do aviso não impede a inclusão", async () => {
    push.mockRejectedValue(new Error("push fora do ar"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await incluir(escalado, "Salmos 1");
    expect(await todas()).toHaveLength(1);
  });

  it("conta por evento e apaga junto com o evento (CASCADE)", async () => {
    await incluir(escalado, "Salmos 1");
    await incluir(escalado, "Salmos 2", "leitura");
    const comPassagens = eventoId;
    const vazio = await culto();
    expect(await contarPassagensPorEvento(db, admin, [comPassagens, vazio])).toEqual(new Map([[comPassagens, 2]]));
    expect(await contarPassagensPorEvento(db, outraIgreja, [comPassagens])).toEqual(new Map());
    expect(await contarPassagensPorEvento(db, admin, [])).toEqual(new Map());

    // Evento sem escala: o CASCADE das passagens é o que está em prova.
    const [solto] = await db.insert(schema.eventos).values({ igrejaId, titulo: "Solto", inicio: new Date() }).returning();
    await incluirPassagem(db, admin, solto.id, { categoria: "outros", referencia: "Salmos 9" });
    await db.delete(schema.eventos).where(eq(schema.eventos.id, solto.id));
    expect(await db.select().from(cultoPassagens).where(eq(cultoPassagens.eventoId, solto.id))).toEqual([]);
  });

  it("monta o texto do WhatsApp agrupado por categoria", async () => {
    await incluir(escalado, "Lucas 21:1-3 NVI");
    await incluirPassagem(db, escalado, eventoId, {
      categoria: "dizimos_ofertas",
      referencia: "1 cr 29:14",
      observacao: "  antes da oferta ",
    });
    const { grupos } = await listarPassagens(db, escalado, eventoId);
    expect(textoPassagens("Culto", grupos)).toBe(
      "Passagens - Culto\n\nDízimos e ofertas\n- 1 Crônicas 29:14 — antes da oferta\n\nPregação\n- Lucas 21:1-3 (NVI)",
    );
  });
});
