import { PGlite } from "@electric-sql/pglite";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { gravarFolgasSemanais } from "@/app/(app)/folgas/semanais";
import * as schema from "@/db/schema";
import type { AnyDb } from "@/lib/auth-core";
import { indisponiveisNoPeriodo } from "@/lib/disponibilidade";
import { dadosMontagem, sugerirMes } from "@/lib/escala/nucleo";
import type { Ator } from "@/lib/ministerios/nucleo";

vi.mock("@/lib/notificar", () => ({
  notificar: vi.fn(async () => undefined),
  notificarUsuarios: vi.fn(async () => undefined),
}));

// 19h30 em São Paulo
const QUARTA = new Date("2026-12-02T22:30:00Z");
const QUINTA = new Date("2026-12-03T22:30:00Z");
const AGORA = new Date("2026-11-30T12:00:00Z");

let db: AnyDb;
let ministerioId: number;
let admin: Ator;
let ana: Ator;
let pendente: Ator;
let forasteiro: Ator;
let eventoQuarta: number;
let eventoQuinta: number;

beforeAll(async () => {
  const pg = drizzle(new PGlite(), { schema });
  await migrate(pg, { migrationsFolder: "./drizzle" });
  db = pg as unknown as AnyDb;
  const [ig] = await db.insert(schema.igrejas).values({ nome: "Igreja" }).returning();
  const [outra] = await db.insert(schema.igrejas).values({ nome: "Outra" }).returning();
  const usuario = async (igrejaId: number, nome: string, papelGlobal: Ator["papelGlobal"] = "voluntario"): Promise<Ator> => {
    const [u] = await db
      .insert(schema.usuarios)
      .values({ igrejaId, nome, email: `${nome}@x.com`, senhaHash: "x", papelGlobal })
      .returning();
    return { id: u.id, igrejaId, papelGlobal };
  };
  admin = await usuario(ig.id, "admin", "admin");
  ana = await usuario(ig.id, "ana");
  pendente = await usuario(ig.id, "pendente");
  forasteiro = await usuario(outra.id, "forasteiro");
  [{ id: ministerioId }] = await db.insert(schema.ministerios).values({ igrejaId: ig.id, nome: "Louvor" }).returning();
  const [funcao] = await db.insert(schema.funcoes).values({ igrejaId: ig.id, ministerioId, nome: "Vocal" }).returning();
  const [membroAna] = await db
    .insert(schema.membrosMinisterio)
    .values({ igrejaId: ig.id, usuarioId: ana.id, ministerioId, status: "aprovado" })
    .returning();
  await db.insert(schema.membrosMinisterio).values([
    { igrejaId: ig.id, usuarioId: pendente.id, ministerioId, status: "pendente" },
    // vínculo cruzado entre igrejas: o join com o ministério precisa descartar
    { igrejaId: outra.id, usuarioId: forasteiro.id, ministerioId, status: "aprovado" },
  ]);
  await db.insert(schema.membroFuncoes).values({ igrejaId: ig.id, membroId: membroAna.id, funcaoId: funcao.id });
  const evento = async (inicio: Date) => {
    const [ev] = await db.insert(schema.eventos).values({ igrejaId: ig.id, titulo: "Culto", inicio }).returning();
    const [esc] = await db
      .insert(schema.escalas)
      .values({ igrejaId: ig.id, eventoId: ev.id, ministerioId, status: "rascunho" })
      .returning();
    await db.insert(schema.escalaItens).values({ igrejaId: ig.id, escalaId: esc.id, funcaoId: funcao.id });
    return ev.id;
  };
  eventoQuarta = await evento(QUARTA);
  eventoQuinta = await evento(QUINTA);
});

beforeEach(async () => {
  await db.delete(schema.folgasSemanais);
});

const linhas = async (ator: Ator) =>
  (
    await db
      .select({ dia: schema.folgasSemanais.diaSemana })
      .from(schema.folgasSemanais)
      .where(eq(schema.folgasSemanais.usuarioId, ator.id))
      .orderBy(asc(schema.folgasSemanais.diaSemana))
  ).map((l) => l.dia);

describe("gravarFolgasSemanais", () => {
  it("salvar o mesmo dia duas vezes deixa uma linha", async () => {
    await gravarFolgasSemanais(db, ana, ["3"]);
    await gravarFolgasSemanais(db, ana, ["3"]);
    expect(await linhas(ana)).toEqual([3]);
  });
  it("ignora repetido, não numérico, decimal e fora da faixa", async () => {
    await gravarFolgasSemanais(db, ana, ["3", "3", "9", "x", "2.5", "", " ", "-1", "03"]);
    expect(await linhas(ana)).toEqual([3]);
  });
  it("grava o conjunto exato", async () => {
    await gravarFolgasSemanais(db, ana, ["1", "3"]);
    await gravarFolgasSemanais(db, ana, ["3", "6"]);
    expect(await linhas(ana)).toEqual([3, 6]);
  });
  it("conjunto vazio apaga todas", async () => {
    await gravarFolgasSemanais(db, ana, ["0", "3"]);
    await gravarFolgasSemanais(db, ana, []);
    expect(await linhas(ana)).toEqual([]);
  });
  it("não altera as linhas de outro usuário", async () => {
    await gravarFolgasSemanais(db, ana, ["3"]);
    await gravarFolgasSemanais(db, pendente, ["5"]);
    await gravarFolgasSemanais(db, pendente, []);
    expect(await linhas(ana)).toEqual([3]);
  });
  it("ator de outra igreja não apaga as linhas", async () => {
    await gravarFolgasSemanais(db, ana, ["3"]);
    await gravarFolgasSemanais(db, { id: ana.id, igrejaId: forasteiro.igrejaId }, []);
    expect(await linhas(ana)).toEqual([3]);
  });
});

describe("escala respeita a folga semanal", () => {
  beforeEach(async () => {
    await db.update(schema.escalaItens).set({ usuarioId: null });
    for (const u of [ana, pendente, forasteiro]) await gravarFolgasSemanais(db, u, ["3"]);
  });

  it("só o membro aprovado da igreja aparece como indisponível", async () => {
    expect(await indisponiveisNoPeriodo(ministerioId, QUARTA, null, db)).toEqual([
      { usuarioId: ana.id, dataInicio: "2026-12-02", dataFim: "2026-12-02" },
    ]);
  });
  it("sugerirMes deixa a pessoa fora da quarta e a usa na quinta", async () => {
    const r = await sugerirMes(db, admin, ministerioId, "2026-12", AGORA);
    expect(r.semCandidato.map((v) => v.eventoId)).toEqual([eventoQuarta]);
    expect(r.usuarios).toEqual([ana.id]);
    const itens = await db
      .select({ eventoId: schema.escalas.eventoId, usuarioId: schema.escalaItens.usuarioId })
      .from(schema.escalaItens)
      .innerJoin(schema.escalas, eq(schema.escalas.id, schema.escalaItens.escalaId))
      .orderBy(asc(schema.escalas.eventoId));
    expect(itens).toEqual([
      { eventoId: eventoQuarta, usuarioId: null },
      { eventoId: eventoQuinta, usuarioId: ana.id },
    ]);
  });
  it("dadosMontagem marca indisponível na quarta e livre na quinta", async () => {
    const bloqueio = async (eventoId: number) =>
      (await dadosMontagem(db, admin, eventoId, ministerioId)).funcoes[0].candidatos.map((c) => c.bloqueio);
    expect(await bloqueio(eventoQuarta)).toEqual(["indisponivel"]);
    expect(await bloqueio(eventoQuinta)).toEqual([null]);
  });
});
