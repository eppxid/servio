import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROTEIROS } from "./roteiros";

const RAIZ = join(__dirname, "..", "..");

function arquivosTsx(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivosTsx(caminho);
    return caminho.endsWith(".tsx") ? [caminho] : [];
  });
}

const alvosNoCodigo = new Set<string>();
for (const arq of arquivosTsx(RAIZ)) {
  for (const m of readFileSync(arq, "utf8").matchAll(/\b(?:data-tour|tour)="([^"]+)"/g)) alvosNoCodigo.add(m[1]);
}
// abas.tsx não carrega no vitest (JSX sem plugin React): lê os href do bloco ABAS como texto.
const blocoAbas = readFileSync(join(RAIZ, "components", "abas.tsx"), "utf8").split("export const ABAS")[1].split("\n};")[0];
for (const m of blocoAbas.matchAll(/href: "([^"]+)"/g)) alvosNoCodigo.add("aba-" + m[1].split("/").pop());

const ROTAS_VALIDAS = new Set([
  "/inicio", "/agenda", "/folgas", "/perfil", "/lider/equipe", "/lider/cultos",
  "/lider/tipos", "/eventos/novo", "/lider/escalar", "/painel",
]);
const ABAS_EQUIPE = new Set(["pedidos", "membros", "funcoes", "ministerios"]);
const SO_ADMIN = ["cultos-novo", "novo-culto-form", "equipe-incluir", "equipe-ministerios-admin"];

const { admin, lider, voluntario } = ROTEIROS;
const todos = Object.entries(ROTEIROS);

describe.each(todos)("roteiro %s", (_nome, roteiro) => {
  it("todo alvo existe no código", () => {
    for (const passo of roteiro) if (passo.alvo) expect(alvosNoCodigo, passo.alvo).toContain(passo.alvo);
  });

  it("toda rota é conhecida e a aba é válida", () => {
    for (const passo of roteiro) {
      const [caminho, query] = passo.rota.split("?");
      expect(ROTAS_VALIDAS, passo.rota).toContain(caminho);
      const aba = new URLSearchParams(query).get("aba");
      if (aba) expect(ABAS_EQUIPE, passo.rota).toContain(aba);
    }
  });

  it("título curto, texto curto e nada vazio", () => {
    for (const passo of roteiro) {
      expect(passo.titulo.trim(), passo.rota).not.toBe("");
      expect(passo.texto.trim(), passo.titulo).not.toBe("");
      expect(passo.titulo.trim().split(/\s+/).length, passo.titulo).toBeLessThanOrEqual(5);
      const frases = passo.texto.split(/[.!?]+(?:\s|$)/).filter((f) => f.trim());
      expect(frases.length, passo.titulo).toBeLessThanOrEqual(3);
    }
  });

  it("começa e termina no centro", () => {
    expect(roteiro[0].alvo).toBeUndefined();
    expect(roteiro[roteiro.length - 1].alvo).toBeUndefined();
  });
});

describe("tamanhos e relações", () => {
  it("tem os tamanhos esperados", () => {
    expect(voluntario).toHaveLength(12);
    expect(lider).toHaveLength(23);
    expect(admin).toHaveLength(27);
  });

  it("o admin contém os passos do líder na mesma ordem", () => {
    let i = 0;
    for (const passo of admin) if (passo === lider[i]) i++;
    expect(i).toBe(lider.length);
  });

  it("o voluntário não vê nada de líder", () => {
    for (const passo of voluntario) {
      expect(passo.rota).not.toMatch(/^\/(lider|painel|eventos)/);
      expect(passo.alvo).not.toBe("modo-lider");
    }
  });

  it("o líder não vê os passos só de admin", () => {
    for (const passo of lider) expect(SO_ADMIN).not.toContain(passo.alvo);
  });

  it("o último passo do voluntário cita o botão de rever", () => {
    expect(voluntario[voluntario.length - 1].texto).toContain("Ver o tutorial de novo");
  });
});
