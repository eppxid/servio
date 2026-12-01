import { describe, expect, it } from "vitest";
import type { RelatorioDoMes } from "@/lib/relatorio/funcoes";
import { textoEscalaDoMes } from "./texto";

function culto(data: string, publicada: boolean, funcoes: RelatorioDoMes["cultos"][number]["funcoes"]): RelatorioDoMes["cultos"][number] {
  return { eventoId: 1, titulo: "Culto de domingo", data, inicio: new Date(`${data}T22:00:00Z`), publicada, funcoes };
}

describe("textoEscalaDoMes", () => {
  it("monta só os cultos publicados, com várias pessoas separadas por vírgula", () => {
    const texto = textoEscalaDoMes("Louvor", "dezembro de 2026", [
      culto("2026-12-06", true, [
        { funcao: "Bateria", pessoas: ["Ana"] },
        { funcao: "Vocal", pessoas: ["Beto", "Carla"] },
      ]),
      culto("2026-12-10", false, [{ funcao: "Baixo", pessoas: ["Rascunho"] }]),
      culto("2026-12-13", true, [{ funcao: "Violão", pessoas: ["Davi"] }]),
    ]);
    expect(texto).toBe(
      [
        "*Escala Louvor — dezembro de 2026*",
        "",
        "*06/12 · Culto de domingo*",
        "• Bateria: Ana",
        "• Vocal: Beto, Carla",
        "",
        "*13/12 · Culto de domingo*",
        "• Violão: Davi",
      ].join("\n"),
    );
  });

  it("devolve vazio sem culto publicado", () => {
    expect(textoEscalaDoMes("Louvor", "dezembro de 2026", [])).toBe("");
    expect(textoEscalaDoMes("Louvor", "dezembro de 2026", [culto("2026-12-06", false, [])])).toBe("");
  });
});
