import { describe, expect, it } from "vitest";
import { formatarReferencia, interpretarReferencia, LIVROS } from "./biblia";

const ref = (livro: string, capitulo: number, versiculos: string | null = null, versao: string | null = null) => ({
  livro,
  capitulo,
  versiculos,
  versao,
});

describe("interpretarReferencia", () => {
  it.each([
    ["1 crônicas 29:14 Nvi", ref("1 Crônicas", 29, "14", "NVI")],
    ["Lucas 21: 1-3 NVI", ref("Lucas", 21, "1-3", "NVI")],
    ["lc 21.1-3", ref("Lucas", 21, "1-3")],
    ["lc. 21.1", ref("Lucas", 21, "1")],
    ["Salmos 23", ref("Salmos", 23)],
    ["salmo 23 ara", ref("Salmos", 23, null, "ARA")],
    ["sl 150", ref("Salmos", 150)],
    ["Jo 3:16 ARA", ref("João", 3, "16", "ARA")],
    ["joao 3:16", ref("João", 3, "16")],
    ["João 3:16", ref("João", 3, "16")],
    ["Jó 3:1", ref("Jó", 3, "1")],
    ["job 42", ref("Jó", 42)],
    ["1 jo 4:8", ref("1 João", 4, "8")],
    ["1jo 4:8", ref("1 João", 4, "8")],
    ["1cr 29:14", ref("1 Crônicas", 29, "14")],
    ["1 cr 29:14", ref("1 Crônicas", 29, "14")],
    ["i cronicas 29:14", ref("1 Crônicas", 29, "14")],
    ["ct 2:1", ref("Cânticos", 2, "1")],
    ["Cântico dos Cânticos 2", ref("Cânticos", 2)],
    ["Lucas 21:1 – 3, 5", ref("Lucas", 21, "1-3,5")],
  ])("%s", (texto, esperado) => {
    expect(interpretarReferencia(texto)).toEqual(esperado);
  });

  it.each([
    "Lucas 99:1",
    "Lucas 0",
    "abc",
    "",
    "Lucas",
    "Lucas 21:",
    "Lucas 21:0",
    "Lucas 21:3-1",
    "Lucas 21:3-3",
    "Lucas 21:1 3",
    "Lucas 21:1,",
    "Lucas 21:1 XYZ",
    "Xyz 1:1",
    "4 João 1",
  ])("recusa %j", (texto) => {
    expect(interpretarReferencia(texto)).toBeNull();
  });

  it("tem os 66 livros e cada um é lido pelo próprio nome", () => {
    expect(LIVROS).toHaveLength(66);
    for (const l of LIVROS) expect(interpretarReferencia(`${l.nome} 1`)?.livro).toBe(l.nome);
  });
});

describe("formatarReferencia", () => {
  it("monta com e sem versículos e versão", () => {
    expect(formatarReferencia(ref("Lucas", 21, "1-3", "NVI"))).toBe("Lucas 21:1-3 (NVI)");
    expect(formatarReferencia(ref("Salmos", 23))).toBe("Salmos 23");
  });
});
