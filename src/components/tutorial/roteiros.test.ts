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
  "/lider/tipos", "/lider/musicas", "/eventos/novo", "/lider/escalar", "/painel",
]);
const ABAS_EQUIPE = new Set(["pedidos", "membros", "funcoes", "ministerios"]);
const ROTA_DO_ALVO: Record<string, string> = {
  "aba-musicas": "/lider/musicas",
  "aba-inicio": "/inicio", "inicio-escala": "/inicio", "inicio-confirmar": "/inicio", "modo-lider": "/inicio", avatar: "/inicio",
  "aba-agenda": "/agenda", "agenda-calendario": "/agenda", "agenda-celular": "/agenda",
  "aba-folgas": "/folgas", "folgas-calendario": "/folgas", "folgas-semanais": "/folgas",
  "aba-perfil": "/perfil", "perfil-servir": "/perfil", "perfil-avisos": "/perfil", "perfil-reconhecimento": "/perfil",
  "aba-equipe": "/lider/equipe", "equipe-ministerio": "/lider/equipe", "equipe-abas": "/lider/equipe",
  "equipe-funcoes": "/lider/equipe?aba=funcoes", "equipe-convite": "/lider/equipe?aba=membros",
  "equipe-incluir": "/lider/equipe?aba=membros", "equipe-pedidos": "/lider/equipe?aba=pedidos",
  "equipe-ministerios-admin": "/lider/equipe?aba=ministerios",
  "aba-cultos": "/lider/cultos", "cultos-calendario": "/lider/cultos", "cultos-tipos": "/lider/cultos", "cultos-novo": "/lider/cultos",
  "tipos-lista": "/lider/tipos", "novo-culto-form": "/eventos/novo",
  "aba-escalar": "/lider/escalar", "escalar-sugerir": "/lider/escalar", "escalar-publicar": "/lider/escalar", "escalar-trocas": "/lider/escalar",
  "aba-painel": "/painel", "painel-resumo": "/painel", "painel-csv": "/painel",
};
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

  it("cada alvo fica na rota da tabela", () => {
    for (const passo of roteiro) if (passo.alvo) expect(passo.rota, passo.alvo).toBe(ROTA_DO_ALVO[passo.alvo]);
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
    expect(lider).toHaveLength(24);
    expect(admin).toHaveLength(28);
  });

  it("o admin contém os passos do líder na mesma ordem", () => {
    let i = 0;
    for (const passo of admin) if (passo === lider[i]) i++;
    expect(i).toBe(lider.length);
  });

  it("os 4 passos de admin ficam nas posições certas", () => {
    const i = (alvo: string) => admin.findIndex((p) => p.alvo === alvo);
    expect(i("equipe-ministerios-admin")).toBe(i("aba-equipe") + 1);
    expect(i("equipe-incluir")).toBe(i("equipe-funcoes") + 1);
    expect(i("equipe-convite")).toBe(i("equipe-incluir") + 1);
    expect(i("cultos-novo")).toBe(i("cultos-calendario") + 1);
    expect(i("novo-culto-form")).toBe(i("tipos-lista") + 1);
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
