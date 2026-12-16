import { describe, expect, it } from "vitest";
import type { CultoDaEscala } from "@/lib/relatorio/escala-do-mes";
import { montarImagem } from "./montagem";

function culto(eventoId: number, linhas: number, situacao: CultoDaEscala["situacao"] = "publicada"): CultoDaEscala {
  return {
    eventoId,
    titulo: "Culto",
    data: "2026-12-06",
    situacao,
    linhas: Array.from({ length: situacao === "publicada" ? linhas : 0 }, (_, i) => ({
      funcaoId: i,
      funcao: `F${i}`,
      usuarioId: 1,
      nome: "Ana",
      situacao: "confirmado" as const,
    })),
  };
}

describe("montarImagem", () => {
  it("soma título, cultos e linhas; culto sem linhas conta 1 linha de aviso", () => {
    const m = montarImagem([culto(1, 2), culto(2, 5, "montagem"), culto(3, 1, "sem_escala")]);
    expect(m.cultos.map((c) => c.eventoId)).toEqual([1, 2, 3]);
    expect(m.restantes).toBe(0);
    expect(m.altura).toBe(220 + (70 + 96) + (70 + 48) + (70 + 48));
  });

  it("sem culto deixa espaço para o aviso", () => {
    expect(montarImagem([])).toEqual({ cultos: [], restantes: 0, altura: 290 });
  });

  it("cabendo exatamente no teto, mostra todos", () => {
    // 17 cultos de 4 linhas: 220 + 17 × 262 = 4674; 18 cultos (4936) passam do teto.
    const m = montarImagem(Array.from({ length: 17 }, (_, i) => culto(i, 4)));
    expect(m).toMatchObject({ restantes: 0, altura: 4674 });
  });

  it("passando do teto, corta em ordem e conta os que sobram, com a linha dentro do teto", () => {
    const m = montarImagem(Array.from({ length: 25 }, (_, i) => culto(i, 4)));
    expect(m.cultos).toHaveLength(17);
    expect(m.restantes).toBe(8);
    expect(m.altura).toBe(220 + 17 * 262 + 70);
    expect(m.altura).toBeLessThanOrEqual(4800);
  });

  it("primeiro culto maior que o teto mostra só as linhas que cabem", () => {
    const m = montarImagem([culto(1, 120), culto(2, 1)]);
    expect(m.cultos).toHaveLength(1);
    expect(m.cultos[0].linhas).toHaveLength(92);
    expect(m.restantes).toBe(1);
    expect(m.altura).toBeLessThanOrEqual(4800);
  });
});
