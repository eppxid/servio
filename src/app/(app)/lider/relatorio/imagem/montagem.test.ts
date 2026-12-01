import { describe, expect, it } from "vitest";
import type { RelatorioDoMes } from "@/lib/relatorio/funcoes";
import { montarImagem } from "./montagem";

function culto(eventoId: number, funcoes: number, publicada = true): RelatorioDoMes["cultos"][number] {
  return {
    eventoId,
    titulo: "Culto",
    data: "2026-12-06",
    inicio: new Date("2026-12-06T22:00:00Z"),
    publicada,
    funcoes: Array.from({ length: funcoes }, (_, i) => ({ funcao: `F${i}`, pessoas: ["Ana"] })),
  };
}

describe("montarImagem", () => {
  it("soma título, cultos publicados e funções", () => {
    const m = montarImagem([culto(1, 2), culto(2, 5, false), culto(3, 1)]);
    expect(m.cultos.map((c) => c.eventoId)).toEqual([1, 3]);
    expect(m.restantes).toBe(0);
    expect(m.altura).toBe(220 + (70 + 96) + (70 + 48));
  });

  it("sem culto publicado deixa espaço para o aviso", () => {
    expect(montarImagem([culto(1, 2, false)])).toEqual({ cultos: [], restantes: 0, altura: 290 });
  });

  it("cabendo exatamente no teto, mostra todos", () => {
    // 8 cultos de 4 funções: 220 + 8 × 262 = 2316, sem linha de "+N".
    const m = montarImagem(Array.from({ length: 8 }, (_, i) => culto(i, 4)));
    expect(m).toMatchObject({ restantes: 0, altura: 2316 });
  });

  it("passando do teto, corta em ordem e conta os que sobram, com a linha dentro do teto", () => {
    const m = montarImagem(Array.from({ length: 12 }, (_, i) => culto(i, 4)));
    expect(m.cultos.map((c) => c.eventoId)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(m.restantes).toBe(4);
    expect(m.altura).toBe(220 + 8 * 262 + 70);
    expect(m.altura).toBeLessThanOrEqual(2400);
  });

  it("primeiro culto maior que o teto mostra só as funções que cabem", () => {
    const m = montarImagem([culto(1, 60), culto(2, 1)]);
    expect(m.cultos).toHaveLength(1);
    expect(m.cultos[0].funcoes).toHaveLength(42);
    expect(m.restantes).toBe(1);
    expect(m.altura).toBeLessThanOrEqual(2400);
  });
});
