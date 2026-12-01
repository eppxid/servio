import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { AnyDb } from "@/lib/auth-core";
import { ErroAcesso, type Ator } from "@/lib/ministerios/nucleo";
import { contarPorFuncao, relatorioDoMes } from "./funcoes";

describe("contarPorFuncao", () => {
  const linha = (eventoId: number, usuarioId: number, nome: string, funcao: string) => ({ eventoId, usuarioId, nome, funcao });

  it("conta nas duas funções quem fez duas no mesmo culto, uma vez por (culto, função, pessoa)", () => {
    const r = contarPorFuncao([linha(1, 1, "Ana", "Vocal"), linha(1, 1, "Ana", "Violão"), linha(1, 1, "Ana", "Vocal")]);
    expect(r).toEqual([{ usuarioId: 1, nome: "Ana", total: 2, porFuncao: { Vocal: 1, Violão: 1 } }]);
  });

  it("ordena por total (maior primeiro) e depois por nome", () => {
    const r = contarPorFuncao([
      linha(1, 3, "Caio", "Vocal"),
      linha(1, 2, "Bia", "Vocal"),
      linha(1, 1, "Édson", "Vocal"),
      linha(2, 3, "Caio", "Vocal"),
    ]);
    expect(r.map((p) => `${p.nome} ${p.total}`)).toEqual(["Caio 2", "Bia 1", "Édson 1"]);
    expect(r[0].porFuncao).toEqual({ Vocal: 2 });
  });

  it("não confunde nome de função com propriedade de objeto", () => {
    expect(contarPorFuncao([linha(1, 1, "Ana", "constructor")])[0].porFuncao.constructor).toBe(1);
  });

  it("lista vazia", () => {
    expect(contarPorFuncao([])).toEqual([]);
  });
});

describe("relatorioDoMes", () => {
  const MES = "2099-03";
  let db: AnyDb;
  let igrejaId: number;
  let admin: Ator;
  let lider: Ator;
  let outroLider: Ator;
  let louvor: number;
  let midia: number;
  let alheio: number;
  let primeiro: number;
  let ultimo: number;
  const pessoas: Record<string, number> = {};

  async function usuario(igreja: number, nome: string, papelGlobal: Ator["papelGlobal"] = "voluntario") {
    const [u] = await db
      .insert(schema.usuarios)
      .values({ igrejaId: igreja, nome, email: `${nome.toLowerCase()}@x.com`, senhaHash: "x", papelGlobal })
      .returning();
    return { id: u.id, igrejaId: igreja, papelGlobal } as Ator;
  }

  async function ministerio(igreja: number, nome: string, funcoes: string[]) {
    const [m] = await db.insert(schema.ministerios).values({ igrejaId: igreja, nome }).returning();
    const fs = await db
      .insert(schema.funcoes)
      .values(funcoes.map((f) => ({ igrejaId: igreja, ministerioId: m.id, nome: f })))
      .returning();
    return { id: m.id, funcoes: Object.fromEntries(fs.map((f) => [f.nome, f.id])) };
  }

  type Item = [funcaoId: number, usuarioId: number | null, status?: "pendente" | "confirmado" | "recusado"];

  async function escala(
    igreja: number,
    ministerioId: number,
    titulo: string,
    inicio: string,
    itens: Item[],
    status: "rascunho" | "publicada" = "publicada",
  ) {
    const [e] = await db.insert(schema.eventos).values({ igrejaId: igreja, titulo, inicio: new Date(inicio) }).returning();
    await escalaNoEvento(igreja, ministerioId, e.id, itens, status);
    return e.id;
  }

  async function escalaNoEvento(
    igreja: number,
    ministerioId: number,
    eventoId: number,
    itens: Item[],
    status: "rascunho" | "publicada" = "publicada",
  ) {
    const [esc] = await db.insert(schema.escalas).values({ igrejaId: igreja, eventoId, ministerioId, status }).returning();
    await db
      .insert(schema.escalaItens)
      .values(itens.map(([funcaoId, usuarioId, s]) => ({ igrejaId: igreja, escalaId: esc.id, funcaoId, usuarioId, status: s ?? "pendente" })));
  }

  beforeAll(async () => {
    const pg = drizzle(new PGlite(), { schema });
    await migrate(pg, { migrationsFolder: "./drizzle" });
    db = pg as unknown as AnyDb;
    [{ id: igrejaId }] = await db.insert(schema.igrejas).values({ nome: "Teste" }).returning();
    admin = await usuario(igrejaId, "Admin", "admin");
    lider = await usuario(igrejaId, "Lider");
    outroLider = await usuario(igrejaId, "Outro");
    for (const nome of ["Ana", "Bia", "Caio"]) pessoas[nome] = (await usuario(igrejaId, nome)).id;
    const l = await ministerio(igrejaId, "Louvor", ["Vocal", "Violão"]);
    const m = await ministerio(igrejaId, "Mídia", ["Câmera"]);
    louvor = l.id;
    midia = m.id;
    await db.insert(schema.membrosMinisterio).values([
      { igrejaId, usuarioId: lider.id, ministerioId: louvor, papel: "lider", status: "aprovado" },
      { igrejaId, usuarioId: outroLider.id, ministerioId: midia, papel: "lider", status: "aprovado" },
    ]);
    const { Vocal, Violão } = l.funcoes;

    // Último dia do mês, 23:30 em Brasília (já é abril em UTC). Inserido primeiro para provar a ordem por início.
    ultimo = await escala(igrejaId, louvor, "Vigília", "2099-03-31T23:30:00-03:00", [[Vocal, pessoas.Ana]], "rascunho");
    primeiro = await escala(igrejaId, louvor, "Culto", "2099-03-01T00:00:00-03:00", [
      [Vocal, pessoas.Bia, "confirmado"],
      [Vocal, pessoas.Ana],
      [Vocal, pessoas.Ana],
      [Violão, pessoas.Ana],
      [Violão, pessoas.Caio, "recusado"],
      [Vocal, null],
    ]);
    // Nada disto entra no relatório do Louvor em março.
    await escalaNoEvento(igrejaId, midia, primeiro, [[m.funcoes["Câmera"], pessoas.Caio]]);
    await escala(igrejaId, louvor, "Só vagas", "2099-03-08T18:00:00-03:00", [[Vocal, null], [Violão, pessoas.Caio, "recusado"]]);
    await escala(igrejaId, louvor, "Fevereiro", "2099-02-28T23:59:00-03:00", [[Vocal, pessoas.Caio]]);
    await escala(igrejaId, louvor, "Abril", "2099-04-01T00:00:00-03:00", [[Vocal, pessoas.Caio]]);

    const [{ id: outraIgreja }] = await db.insert(schema.igrejas).values({ nome: "Outra" }).returning();
    const de = await usuario(outraIgreja, "Davi");
    const a = await ministerio(outraIgreja, "Louvor alheio", ["Vocal"]);
    alheio = a.id;
    await escala(outraIgreja, alheio, "Culto alheio", "2099-03-01T18:00:00-03:00", [[a.funcoes.Vocal, de.id]]);
    // Escala de outra igreja apontando (por erro) para o ministério daqui: o filtro de igreja barra.
    await escala(outraIgreja, louvor, "Intruso", "2099-03-15T18:00:00-03:00", [[Vocal, de.id]]);
  });

  it("traz só os cultos do mês com gente, sem recusados nem vagas, em ordem", async () => {
    const r = await relatorioDoMes(db, lider, louvor, MES);
    expect(r.cultos).toEqual([
      {
        eventoId: primeiro,
        titulo: "Culto",
        data: "2099-03-01",
        inicio: new Date("2099-03-01T00:00:00-03:00"),
        publicada: true,
        funcoes: [
          { funcao: "Violão", pessoas: ["Ana"] },
          { funcao: "Vocal", pessoas: ["Ana", "Bia"] },
        ],
      },
      {
        eventoId: ultimo,
        titulo: "Vigília",
        data: "2099-03-31",
        inicio: new Date("2099-03-31T23:30:00-03:00"),
        publicada: false,
        funcoes: [{ funcao: "Vocal", pessoas: ["Ana"] }],
      },
    ]);
    expect(r.funcoes).toEqual(["Violão", "Vocal"]);
    expect(r.contagem).toEqual([
      { usuarioId: pessoas.Ana, nome: "Ana", total: 3, porFuncao: { Violão: 1, Vocal: 2 } },
      { usuarioId: pessoas.Bia, nome: "Bia", total: 1, porFuncao: { Vocal: 1 } },
    ]);
  });

  it("mês sem escala vem vazio", async () => {
    expect(await relatorioDoMes(db, lider, louvor, "2099-07")).toEqual({ cultos: [], contagem: [], funcoes: [] });
  });

  it("líder de outro ministério e voluntário recebem ErroAcesso", async () => {
    await expect(relatorioDoMes(db, outroLider, louvor, MES)).rejects.toBeInstanceOf(ErroAcesso);
    await expect(relatorioDoMes(db, { id: pessoas.Ana, igrejaId, papelGlobal: "voluntario" }, louvor, MES)).rejects.toBeInstanceOf(
      ErroAcesso,
    );
  });

  it("admin vê qualquer ministério da igreja, mas não o de outra", async () => {
    expect((await relatorioDoMes(db, admin, louvor, MES)).cultos).toHaveLength(2);
    expect((await relatorioDoMes(db, admin, midia, MES)).cultos.map((c) => c.funcoes)).toEqual([
      [{ funcao: "Câmera", pessoas: ["Caio"] }],
    ]);
    await expect(relatorioDoMes(db, admin, alheio, MES)).rejects.toBeInstanceOf(ErroAcesso);
  });
});
