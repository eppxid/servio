import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { hashSenha, type AnyDb } from "@/lib/auth-core";
import { criarMinisterio, definirLider, type Ator } from "@/lib/ministerios/nucleo";
import {
  concluirTutorial,
  lerTutorial,
  perfilDoTutorial,
  perfilDoUsuario,
  tutorialPendente,
} from "@/lib/tutorial/nucleo";

let db: AnyDb;
let admin: Ator;
let lider: Ator;
let liderSemMin: Ator;
let voluntario: Ator;

async function usuario(igrejaId: number, email: string, papelGlobal: Ator["papelGlobal"] = "voluntario") {
  const [u] = await db
    .insert(schema.usuarios)
    .values({ igrejaId, nome: email, email, senhaHash: await hashSenha("senha-12345"), papelGlobal })
    .returning();
  return { id: u.id, igrejaId, papelGlobal } as Ator;
}

beforeAll(async () => {
  const pg = drizzle(new PGlite(), { schema });
  await migrate(pg, { migrationsFolder: "./drizzle" });
  db = pg as unknown as AnyDb;
  const [igreja] = await db.insert(schema.igrejas).values({ nome: "Teste" }).returning();
  admin = await usuario(igreja.id, "admin@x.com", "admin");
  lider = await usuario(igreja.id, "lider@x.com");
  liderSemMin = await usuario(igreja.id, "lider2@x.com", "lider");
  voluntario = await usuario(igreja.id, "vol@x.com");
  const min = await criarMinisterio(db, admin, "Louvor");
  await definirLider(db, admin, min.id, lider.id, true);
});

describe("perfilDoTutorial", () => {
  it("separa admin, líder e voluntário", () => {
    expect(perfilDoTutorial("admin", false)).toBe("admin");
    expect(perfilDoTutorial("admin", true)).toBe("admin");
    expect(perfilDoTutorial("voluntario", true)).toBe("lider");
    expect(perfilDoTutorial("lider", true)).toBe("lider");
    expect(perfilDoTutorial("lider", false)).toBe("voluntario");
    expect(perfilDoTutorial("voluntario", false)).toBe("voluntario");
  });

  it("calcula com o banco", async () => {
    expect(await perfilDoUsuario(db, admin)).toBe("admin");
    expect(await perfilDoUsuario(db, lider)).toBe("lider");
    expect(await perfilDoUsuario(db, liderSemMin)).toBe("voluntario");
    expect(await perfilDoUsuario(db, voluntario)).toBe("voluntario");
  });
});

describe("tutorialPendente", () => {
  it("pendente = chave ausente", () => {
    expect(tutorialPendente({}, "admin")).toBe(true);
    expect(tutorialPendente(null, "admin")).toBe(true);
    expect(tutorialPendente(undefined, "lider")).toBe(true);
    expect(tutorialPendente({ admin: "2026-01-01T00:00:00.000Z" }, "admin")).toBe(false);
    expect(tutorialPendente({ voluntario: "2026-01-01T00:00:00.000Z" }, "lider")).toBe(true);
  });
});

describe("concluirTutorial", () => {
  it("usuário novo lê {}", async () => {
    const novo = await usuario(voluntario.igrejaId, "novo@x.com");
    expect(await lerTutorial(db, novo.id)).toEqual({});
  });

  it("conclusão de voluntário não marca líder", async () => {
    const u = await usuario(voluntario.igrejaId, "sobe@x.com");
    await concluirTutorial(db, u.id, "voluntario", new Date("2026-03-01T10:00:00Z"));
    const mapa = await lerTutorial(db, u.id);
    expect(tutorialPendente(mapa, "voluntario")).toBe(false);
    expect(tutorialPendente(mapa, "lider")).toBe(true);
    await concluirTutorial(db, u.id, "lider", new Date("2026-04-01T10:00:00Z"));
    expect(await lerTutorial(db, u.id)).toEqual({
      voluntario: "2026-03-01T10:00:00.000Z",
      lider: "2026-04-01T10:00:00.000Z",
    });
  });

  it("2ª conclusão mantém a data da 1ª", async () => {
    const u = await usuario(voluntario.igrejaId, "repete@x.com");
    await concluirTutorial(db, u.id, "voluntario", new Date("2026-03-01T10:00:00Z"));
    await concluirTutorial(db, u.id, "voluntario", new Date("2026-05-01T10:00:00Z"));
    expect(await lerTutorial(db, u.id)).toEqual({ voluntario: "2026-03-01T10:00:00.000Z" });
  });

  it("usuário inexistente não lança", async () => {
    await expect(concluirTutorial(db, 999999, "admin")).resolves.toBeUndefined();
    expect(await lerTutorial(db, 999999)).toEqual({});
  });
});
