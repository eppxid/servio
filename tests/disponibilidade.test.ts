import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { AnyDb } from "@/lib/auth-core";
import {
  diasDaSemanaNoMes,
  estaIndisponivel,
  expandirFolgasSemanais,
  indisponiveisNoPeriodo,
  todaSemana,
  type Indisponibilidade,
} from "@/lib/disponibilidade";

const lista: Indisponibilidade[] = [
  { usuarioId: 1, dataInicio: "2026-11-10", dataFim: "2026-11-15" },
];

describe("estaIndisponivel", () => {
  it("lista vazia nunca bloqueia", () => {
    expect(estaIndisponivel(1, "2026-11-10", "2026-11-10", [])).toBe(false);
  });
  it("sobreposição parcial: começa antes, termina dentro", () => {
    expect(estaIndisponivel(1, "2026-11-08", "2026-11-11", lista)).toBe(true);
  });
  it("sobreposição parcial: começa dentro, termina depois", () => {
    expect(estaIndisponivel(1, "2026-11-14", "2026-11-20", lista)).toBe(true);
  });
  it("limite de dia é inclusivo nas duas pontas", () => {
    expect(estaIndisponivel(1, "2026-11-15", null, lista)).toBe(true);
    expect(estaIndisponivel(1, "2026-11-05", "2026-11-10", lista)).toBe(true);
    expect(estaIndisponivel(1, "2026-11-16", null, lista)).toBe(false);
    expect(estaIndisponivel(1, "2026-11-01", "2026-11-09", lista)).toBe(false);
  });
  it("ignora período de outro usuário", () => {
    expect(estaIndisponivel(2, "2026-11-12", null, lista)).toBe(false);
  });
  it("usa o dia no fuso de São Paulo", () => {
    // 01:00 UTC de 16/11 ainda é 15/11 (22h) em São Paulo
    expect(estaIndisponivel(1, new Date("2026-11-16T01:00:00Z"), null, lista)).toBe(true);
    expect(estaIndisponivel(1, new Date("2026-11-16T04:00:00Z"), null, lista)).toBe(false);
  });
});

describe("diasDaSemanaNoMes", () => {
  it("lista os domingos de novembro/2026", () => {
    expect(diasDaSemanaNoMes(2026, 11, 0)).toEqual([
      "2026-11-01",
      "2026-11-08",
      "2026-11-15",
      "2026-11-22",
      "2026-11-29",
    ]);
  });
  it("conta terças de fevereiro bissexto de 2028", () => {
    expect(diasDaSemanaNoMes(2028, 2, 2)).toHaveLength(5);
  });
});

describe("expandirFolgasSemanais", () => {
  // 2026-12-02 é uma quarta-feira (3)
  const quarta = [{ usuarioId: 7, diaSemana: 3 }];
  const datas = (di: string, df: string) => expandirFolgasSemanais(quarta, di, df).map((i) => i.dataInicio);

  it("período de um dia que cai no dia vira período de um dia", () => {
    expect(expandirFolgasSemanais(quarta, "2026-12-02", "2026-12-02")).toEqual([
      { usuarioId: 7, dataInicio: "2026-12-02", dataFim: "2026-12-02" },
    ]);
  });
  it("período de um dia que não cai no dia fica vazio", () => {
    expect(datas("2026-12-03", "2026-12-03")).toEqual([]);
  });
  it("mês inteiro tem 4 ou 5 datas", () => {
    expect(datas("2026-11-01", "2026-11-30")).toHaveLength(4);
    expect(datas("2026-12-01", "2026-12-31")).toEqual([
      "2026-12-02",
      "2026-12-09",
      "2026-12-16",
      "2026-12-23",
      "2026-12-30",
    ]);
  });
  it("sete dias começando em outro dia da semana têm uma data", () => {
    expect(datas("2026-12-04", "2026-12-10")).toEqual(["2026-12-09"]);
  });
  it("cruza o ano", () => {
    expect(datas("2026-12-28", "2027-01-08")).toEqual(["2026-12-30", "2027-01-06"]);
  });
  it("período vazio devolve lista vazia", () => {
    expect(datas("2026-12-09", "2026-12-02")).toEqual([]);
  });
});

describe("todaSemana", () => {
  it("concorda o artigo com o nome do dia", () => {
    expect([0, 3, 6].map(todaSemana)).toEqual(["todo domingo", "toda quarta", "todo sábado"]);
  });
});

describe("indisponiveisNoPeriodo", () => {
  let banco: AnyDb;
  let min1: number;
  let min2: number;

  beforeAll(async () => {
    const pg = drizzle(new PGlite(), { schema });
    await migrate(pg, { migrationsFolder: "./drizzle" });
    banco = pg as unknown as AnyDb;
    const [ig] = await banco.insert(schema.igrejas).values({ nome: "T" }).returning();
    const [outra] = await banco.insert(schema.igrejas).values({ nome: "Outra" }).returning();
    const novoUsuario = async (igrejaId: number, email: string) =>
      (
        await banco
          .insert(schema.usuarios)
          .values({ igrejaId, nome: email, email, senhaHash: "x" })
          .returning()
      )[0].id;
    const [m1] = await banco
      .insert(schema.ministerios)
      .values({ igrejaId: ig.id, nome: "A" })
      .returning();
    const [m2] = await banco
      .insert(schema.ministerios)
      .values({ igrejaId: ig.id, nome: "B" })
      .returning();
    min1 = m1.id;
    min2 = m2.id;
    const aprovado = await novoUsuario(ig.id, "a@x.com");
    const pendente = await novoUsuario(ig.id, "p@x.com");
    const forasteiro = await novoUsuario(outra.id, "f@x.com");
    await banco.insert(schema.membrosMinisterio).values([
      { igrejaId: ig.id, usuarioId: aprovado, ministerioId: min1, status: "aprovado" },
      { igrejaId: ig.id, usuarioId: pendente, ministerioId: min1, status: "pendente" },
    ]);
    await banco.insert(schema.indisponibilidades).values([
      {
        igrejaId: ig.id,
        usuarioId: aprovado,
        dataInicio: "2026-11-10",
        dataFim: "2026-11-12",
        motivo: "viagem",
      },
      { igrejaId: ig.id, usuarioId: pendente, dataInicio: "2026-11-10", dataFim: "2026-11-12" },
      { igrejaId: outra.id, usuarioId: forasteiro, dataInicio: "2026-11-10", dataFim: "2026-11-12" },
    ]);
  });

  it("devolve só membros aprovados do ministério, sem o motivo", async () => {
    const r = await indisponiveisNoPeriodo(min1, "2026-11-11", "2026-11-11", banco);
    expect(r).toHaveLength(1);
    expect(r[0]).not.toHaveProperty("motivo");
    expect(r[0].dataInicio).toBe("2026-11-10");
  });
  it("acesso negado: ministério sem membros aprovados não devolve nada", async () => {
    expect(await indisponiveisNoPeriodo(min2, "2026-11-11", null, banco)).toEqual([]);
  });
  it("período fora da janela não devolve", async () => {
    expect(await indisponiveisNoPeriodo(min1, "2026-11-13", "2026-11-20", banco)).toEqual([]);
  });
});
