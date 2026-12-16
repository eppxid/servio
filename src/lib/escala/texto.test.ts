import { describe, expect, it } from "vitest";
import type { CultoDaEscala, LinhaEscala } from "@/lib/relatorio/escala-do-mes";
import { textoEscalaDoMes } from "./texto";

function culto(data: string, situacao: CultoDaEscala["situacao"], linhas: LinhaEscala[] = []): CultoDaEscala {
  return { eventoId: 1, titulo: "Culto de domingo", data, situacao, linhas };
}

const pessoa = (funcaoId: number, funcao: string, nome: string, situacao: "confirmado" | "aguardando"): LinhaEscala => ({
  funcaoId,
  funcao,
  usuarioId: funcaoId,
  nome,
  situacao,
});

describe("textoEscalaDoMes", () => {
  it("mostra a situação de cada pessoa, a vaga aberta, a escala em montagem e o culto sem escala", () => {
    const texto = textoEscalaDoMes("Louvor", "dezembro de 2026", [
      culto("2026-12-06", "publicada", [
        pessoa(1, "Bateria", "Ana", "confirmado"),
        pessoa(2, "Vocal", "Beto", "aguardando"),
        { funcaoId: 2, funcao: "Vocal", usuarioId: null, nome: null, situacao: "aberta" },
      ]),
      culto("2026-12-10", "montagem"),
      culto("2026-12-13", "sem_escala"),
    ]);
    expect(texto).toBe(
      [
        "*Escala Louvor — dezembro de 2026*",
        "",
        "*06/12 · Culto de domingo*",
        "• Bateria: Ana (confirmado)",
        "• Vocal: Beto (aguardando)",
        "• Vocal: vaga aberta",
        "",
        "*10/12 · Culto de domingo*",
        "• Escala em montagem",
        "",
        "*13/12 · Culto de domingo*",
        "• Sem escala",
      ].join("\n"),
    );
  });

  it("devolve vazio sem culto", () => {
    expect(textoEscalaDoMes("Louvor", "dezembro de 2026", [])).toBe("");
  });
});
