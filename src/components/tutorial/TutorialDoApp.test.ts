import { describe, expect, it } from "vitest";
import { deveAbrirSozinho } from "./abertura";

describe("deveAbrirSozinho", () => {
  it("abre quando pendente, não concluído e fora do assistente", () => {
    expect(deveAbrirSozinho({ pendente: true, concluido: false, caminho: "/inicio" })).toBe(true);
  });
  it("não abre em /lider/configurar nem nas subrotas", () => {
    expect(deveAbrirSozinho({ pendente: true, concluido: false, caminho: "/lider/configurar" })).toBe(false);
    expect(deveAbrirSozinho({ pendente: true, concluido: false, caminho: "/lider/configurar/passo-2" })).toBe(false);
  });
  it("não abre sem pendência", () => {
    expect(deveAbrirSozinho({ pendente: false, concluido: false, caminho: "/inicio" })).toBe(false);
  });
  it("não abre depois de concluir", () => {
    expect(deveAbrirSozinho({ pendente: true, concluido: true, caminho: "/inicio" })).toBe(false);
  });
  it("abre em outra tela do modo líder", () => {
    expect(deveAbrirSozinho({ pendente: true, concluido: false, caminho: "/lider/cultos" })).toBe(true);
  });
});
