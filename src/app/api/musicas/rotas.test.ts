import { beforeEach, describe, expect, it, vi } from "vitest";

const usuarioAtual = vi.fn();
vi.mock("@/lib/auth", () => ({ usuarioAtual: () => usuarioAtual() }));

const temPapel = vi.fn();
vi.mock("@/lib/auth-core", () => ({ temPapel: (...a: unknown[]) => temPapel(...a) }));
vi.mock("@/db", () => ({ db: () => ({}) }));

const buscarMusicas = vi.fn();
const linkDeezerPorIsrc = vi.fn();
vi.mock("@/lib/repertorio/busca", () => ({
  buscarMusicas: (q: string) => buscarMusicas(q),
  linkDeezerPorIsrc: (i: string) => linkDeezerPorIsrc(i),
}));

import { GET as busca } from "./busca/route";
import { GET as deezer } from "./deezer/route";

const req = (rota: string, query: string) => new Request(`http://x/api/musicas/${rota}?${query}`);

const lider = { id: 1, igrejaId: 1, papelGlobal: "lider" };

beforeEach(() => {
  vi.clearAllMocks();
  usuarioAtual.mockResolvedValue(lider);
  // Simplificação do mock: voluntário aqui não lidera ministério; admin e líder global passam.
  temPapel.mockImplementation(async (_db, u: { papelGlobal: string }) => u.papelGlobal !== "voluntario");
});

describe("GET /api/musicas/busca", () => {
  it("sem sessão = 401 e não busca", async () => {
    usuarioAtual.mockResolvedValue(null);
    const r = await busca(req("busca", "q=bondade"));
    expect(r.status).toBe(401);
    expect(buscarMusicas).not.toHaveBeenCalled();
  });
  it("voluntário = 403 e não busca", async () => {
    const voluntario = { ...lider, papelGlobal: "voluntario" };
    usuarioAtual.mockResolvedValue(voluntario);
    const r = await busca(req("busca", "q=bondade"));
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ erro: "Só líderes" });
    expect(temPapel).toHaveBeenCalledWith({}, voluntario, "lider");
    expect(buscarMusicas).not.toHaveBeenCalled();
  });
  it("admin = 200", async () => {
    usuarioAtual.mockResolvedValue({ ...lider, papelGlobal: "admin" });
    buscarMusicas.mockResolvedValue([]);
    expect((await busca(req("busca", "q=bondade"))).status).toBe(200);
  });
  it("líder = 200 { sugestoes }", async () => {
    buscarMusicas.mockResolvedValue([{ titulo: "A" }]);
    const r = await busca(req("busca", "q=bondade"));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ sugestoes: [{ titulo: "A" }] });
    expect(buscarMusicas).toHaveBeenCalledWith("bondade");
  });
  it("q ausente ou com menos de 2 caracteres = lista vazia, sem busca", async () => {
    for (const query of ["", "q=a", "q=%20%20a%20"]) {
      const r = await busca(req("busca", query));
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ sugestoes: [] });
    }
    expect(buscarMusicas).not.toHaveBeenCalled();
  });
  it("corta q em 100 caracteres, depois do trim", async () => {
    buscarMusicas.mockResolvedValue([]);
    await busca(req("busca", `q=%20%20${"a".repeat(150)}`));
    expect(buscarMusicas).toHaveBeenCalledWith("a".repeat(100));
  });
});

describe("GET /api/musicas/deezer", () => {
  it("sem sessão = 401", async () => {
    usuarioAtual.mockResolvedValue(null);
    expect((await deezer(req("deezer", "isrc=BRABC2400001"))).status).toBe(401);
  });
  it("voluntário = 403 antes de validar o ISRC, sem consulta", async () => {
    usuarioAtual.mockResolvedValue({ ...lider, papelGlobal: "voluntario" });
    for (const isrc of ["BRABC2400001", "abc"]) {
      const r = await deezer(req("deezer", `isrc=${isrc}`));
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ erro: "Só líderes" });
    }
    expect(linkDeezerPorIsrc).not.toHaveBeenCalled();
  });
  it("admin = 200", async () => {
    usuarioAtual.mockResolvedValue({ ...lider, papelGlobal: "admin" });
    linkDeezerPorIsrc.mockResolvedValue(null);
    expect((await deezer(req("deezer", "isrc=BRABC2400001"))).status).toBe(200);
  });
  it("ISRC inválido = 400 e não consulta", async () => {
    for (const isrc of ["", "abc", "brabc2400001", "BRABC24000012", "BRABC240000"]) {
      expect((await deezer(req("deezer", `isrc=${isrc}`))).status).toBe(400);
    }
    expect(linkDeezerPorIsrc).not.toHaveBeenCalled();
  });
  it("ISRC válido = 200 { url }", async () => {
    linkDeezerPorIsrc.mockResolvedValue("https://www.deezer.com/track/1");
    const r = await deezer(req("deezer", "isrc=BRABC2400001"));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ url: "https://www.deezer.com/track/1" });
  });
  it("Deezer sem a faixa = { url: null }", async () => {
    linkDeezerPorIsrc.mockResolvedValue(null);
    const r = await deezer(req("deezer", "isrc=BRABC2400001"));
    expect(await r.json()).toEqual({ url: null });
  });
});
