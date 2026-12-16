import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { AnyDb } from "@/lib/auth-core";
import { ErroAcesso, type Ator } from "@/lib/ministerios/nucleo";
import { escalaDoMes } from "./escala-do-mes";

describe("escalaDoMes", () => {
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
  let vocal: number;
  let biaDupla: number;
  let semItem: number;
  let rascunhoVazio: number;
  let soOutro: number;
  let semEscalaId: number;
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
    if (itens.length === 0) return;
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
    for (const nome of ["Ana", "Bia", "Caio", "Dora"]) pessoas[nome] = (await usuario(igrejaId, nome)).id;
    const l = await ministerio(igrejaId, "Louvor", ["Vocal", "Violão"]);
    const m = await ministerio(igrejaId, "Mídia", ["Câmera"]);
    louvor = l.id;
    midia = m.id;
    await db.insert(schema.membrosMinisterio).values([
      { igrejaId, usuarioId: lider.id, ministerioId: louvor, papel: "lider", status: "aprovado" },
      { igrejaId, usuarioId: outroLider.id, ministerioId: midia, papel: "lider", status: "aprovado" },
    ]);
    const { Vocal, Violão } = l.funcoes;
    vocal = Vocal;

    // Último dia do mês, 23:30 em Brasília. Inserido primeiro para provar a ordem por início.
    ultimo = await escala(igrejaId, louvor, "Vigília", "2099-03-31T23:30:00-03:00", [[Vocal, pessoas.Dora]], "rascunho");
    primeiro = await escala(igrejaId, louvor, "Culto", "2099-03-01T00:00:00-03:00", [
      [Vocal, pessoas.Bia, "confirmado"],
      [Vocal, pessoas.Ana],
      [Vocal, pessoas.Ana, "confirmado"],
      [Violão, pessoas.Ana],
      [Violão, pessoas.Caio, "recusado"],
      [Violão, pessoas.Bia, "recusado"],
      [Violão, pessoas.Bia, "confirmado"],
      [Vocal, null],
      [Vocal, null],
      [Violão, null, "confirmado"],
    ]);
    // Escala só do outro ministério no mesmo culto: o Louvor não vê.
    await escalaNoEvento(igrejaId, midia, primeiro, [[m.funcoes["Câmera"], pessoas.Caio]]);
    semItem = await escala(igrejaId, louvor, "Publicada vazia", "2099-03-05T18:00:00-03:00", []);
    rascunhoVazio = await escala(igrejaId, louvor, "Rascunho vazio", "2099-03-06T18:00:00-03:00", [], "rascunho");
    soOutro = await escala(igrejaId, midia, "Só mídia", "2099-03-07T18:00:00-03:00", [[m.funcoes["Câmera"], pessoas.Caio]]);
    const [semEscala] = await db.insert(schema.eventos).values({ igrejaId, titulo: "Sem escala", inicio: new Date("2099-03-08T18:00:00-03:00") }).returning();
    semEscalaId = semEscala.id;
    biaDupla = await escala(igrejaId, louvor, "Bia dupla", "2099-03-20T18:00:00-03:00", [
      [Vocal, pessoas.Bia, "recusado"],
      [Vocal, pessoas.Bia, "confirmado"],
    ]);
    await escala(igrejaId, louvor, "Fevereiro", "2099-02-28T23:59:00-03:00", [[Vocal, pessoas.Caio]]);
    await escala(igrejaId, louvor, "Abril", "2099-04-01T00:00:00-03:00", [[Vocal, pessoas.Caio]]);

    const [{ id: outraIgreja }] = await db.insert(schema.igrejas).values({ nome: "Outra" }).returning();
    const de = await usuario(outraIgreja, "Davi");
    const a = await ministerio(outraIgreja, "Louvor alheio", ["Vocal"]);
    alheio = a.id;
    await escala(outraIgreja, alheio, "Culto alheio", "2099-03-01T18:00:00-03:00", [[a.funcoes.Vocal, de.id]]);
    await escala(outraIgreja, louvor, "Intruso", "2099-03-15T18:00:00-03:00", [[Vocal, de.id]]);
  });

  it("traz todos os cultos do mês por início e id, com a situação de cada um", async () => {
    const r = await escalaDoMes(db, lider, louvor, MES);
    expect(r.cultos.map((c) => [c.eventoId, c.situacao])).toEqual([
      [primeiro, "publicada"],
      [semItem, "sem_escala"],
      [rascunhoVazio, "sem_escala"],
      [soOutro, "sem_escala"],
      [semEscalaId, "sem_escala"],
      [biaDupla, "publicada"],
      [ultimo, "montagem"],
    ]);
    expect(r.cultos[0].data).toBe("2099-03-01");
    expect(r.cultos[6].data).toBe("2099-03-31");
  });

  it("publicada: uma linha por vaga, ordenada, com recusado como vaga aberta e sem duplicata", async () => {
    const [culto] = (await escalaDoMes(db, lider, louvor, MES)).cultos;
    const vista = culto.linhas.map((l) => `${l.funcao}|${l.nome}|${l.situacao}`);
    expect(vista).toEqual([
      "Violão|Ana|aguardando",
      "Violão|Bia|confirmado",
      "Violão|null|aberta",
      "Violão|null|aberta",
      "Violão|null|aberta",
      "Vocal|Ana|confirmado",
      "Vocal|Bia|confirmado",
      "Vocal|null|aberta",
      "Vocal|null|aberta",
    ]);
  });

  it("rascunho não vaza nome e culto de outra igreja não aparece", async () => {
    const r = await escalaDoMes(db, lider, louvor, MES);
    expect(JSON.stringify(r)).not.toContain("Dora");
    expect(r.cultos.some((c) => c.titulo === "Culto alheio" || c.titulo === "Intruso")).toBe(false);
    expect(r.cultos.every((c) => c.situacao === "publicada" || c.linhas.length === 0)).toBe(true);
  });

  it("2 vagas abertas na mesma função são 2 linhas", async () => {
    const [culto] = (await escalaDoMes(db, lider, louvor, MES)).cultos;
    expect(culto.linhas.filter((l) => l.funcaoId === vocal && l.situacao === "aberta")).toHaveLength(2);
  });

  it("pessoa com 1 recusado e 1 confirmado na mesma função vira pessoa + vaga aberta", async () => {
    const culto = (await escalaDoMes(db, lider, louvor, MES)).cultos.find((c) => c.eventoId === biaDupla)!;
    expect(culto.linhas.map((l) => `${l.funcao}|${l.nome}|${l.situacao}`)).toEqual(["Vocal|Bia|confirmado", "Vocal|null|aberta"]);
  });

  it("item sem usuário é vaga aberta em qualquer status", async () => {
    const [culto] = (await escalaDoMes(db, lider, louvor, MES)).cultos;
    expect(culto.linhas.filter((l) => l.funcao === "Violão" && l.situacao === "aberta")).toHaveLength(3);
  });

  it("mês sem culto vem vazio", async () => {
    expect(await escalaDoMes(db, lider, louvor, "2099-07")).toEqual({ cultos: [] });
  });

  it("líder de outro ministério e voluntário recebem ErroAcesso; admin não vê ministério de outra igreja", async () => {
    await expect(escalaDoMes(db, outroLider, louvor, MES)).rejects.toBeInstanceOf(ErroAcesso);
    await expect(escalaDoMes(db, { id: pessoas.Ana, igrejaId, papelGlobal: "voluntario" }, louvor, MES)).rejects.toBeInstanceOf(ErroAcesso);
    await expect(escalaDoMes(db, admin, alheio, MES)).rejects.toBeInstanceOf(ErroAcesso);
    expect((await escalaDoMes(db, admin, midia, MES)).cultos.find((c) => c.eventoId === soOutro)?.situacao).toBe("publicada");
  });
});
