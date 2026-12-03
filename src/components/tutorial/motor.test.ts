import { describe, expect, it } from "vitest";
import { lerIndice, mesmaRota, posicaoDoCartao } from "./motor";

const cartao = { w: 300, h: 150 };
const celular = { w: 390, h: 844, rodape: 64 };

describe("posicaoDoCartao", () => {
  it("põe o cartão abaixo do alvo quando cabe", () => {
    const p = posicaoDoCartao({ top: 100, left: 45, width: 300, height: 40 }, cartao, celular);
    expect(p).toEqual({ x: 45, y: 156 });
  });

  it("põe acima quando não cabe abaixo", () => {
    const p = posicaoDoCartao({ top: 600, left: 45, width: 300, height: 40 }, cartao, celular);
    expect(p).toEqual({ x: 45, y: 434 });
  });

  it("prende na borda de baixo, acima do rodapé, quando o alvo é alto", () => {
    const p = posicaoDoCartao({ top: 50, left: 0, width: 390, height: 700 }, cartao, celular);
    expect(p.y).toBe(844 - 64 - 16 - 150);
    expect(p.x).toBe(45);
  });

  it("não sai por baixo com o alvo abaixo da viewport", () => {
    const p = posicaoDoCartao({ top: 2000, left: 45, width: 300, height: 40 }, cartao, celular);
    expect(p.y).toBe(844 - 64 - 16 - 150);
  });

  it("centraliza sem alvo", () => {
    const p = posicaoDoCartao(null, cartao, { w: 1280, h: 800, rodape: 0 });
    expect(p).toEqual({ x: 490, y: 325 });
  });

  it("não sai pela esquerda com o alvo na borda", () => {
    const p = posicaoDoCartao({ top: 100, left: 0, width: 40, height: 40 }, cartao, celular);
    expect(p.x).toBe(16);
  });

  it("não sai pela direita com o alvo na borda", () => {
    const p = posicaoDoCartao({ top: 100, left: 350, width: 40, height: 40 }, cartao, celular);
    expect(p.x).toBe(390 - 300 - 16);
  });

  it("não passa do topo com o alvo acima da tela", () => {
    const p = posicaoDoCartao({ top: -200, left: 45, width: 300, height: 40 }, cartao, celular);
    expect(p.y).toBe(16);
  });
});

describe("mesmaRota", () => {
  it("ignora a ordem da query", () => expect(mesmaRota("/a?x=1&y=2", "/a?y=2&x=1")).toBe(true));
  it("ignora a barra final", () => expect(mesmaRota("/lider/equipe/", "/lider/equipe")).toBe(true));
  it("ignora o hash", () => expect(mesmaRota("/a?x=1#topo", "/a?x=1")).toBe(true));
  it("query a mais é outra rota", () => expect(mesmaRota("/a?x=1&y=2", "/a?x=1")).toBe(false));
  it("chave repetida conta", () => expect(mesmaRota("/a?a=1&a=2", "/a?a=1")).toBe(false));
  it("pathname diferente", () => expect(mesmaRota("/a", "/b")).toBe(false));
  it("raiz", () => expect(mesmaRota("/", "/")).toBe(true));
});

describe("lerIndice", () => {
  it.each([
    [null, 3, 0],
    ["abc", 3, 0],
    ["-1", 3, 0],
    ["99", 3, 0],
    ["1.5", 3, 0],
    ["2", 3, 2],
    ["0", 0, 0],
    ["2", 0, 0],
  ])("%s com total %i → %i", (valor, total, esperado) => expect(lerIndice(valor, total)).toBe(esperado));
});
