import { beforeEach, describe, expect, it, vi } from "vitest";

const usuarioAtual = vi.fn();
vi.mock("@/lib/auth", () => ({ usuarioAtual: () => usuarioAtual() }));

const buscarMusicas = vi.fn();
const linkDeezerPorIsrc = vi.fn();
vi.mock("@/lib/repertorio/busca", () => ({
  buscarMusicas: (q: string) => buscarMusicas(q),
  linkDeezerPorIsrc: (i: string) => linkDeezerPorIsrc(i),
}));

import { GET as busca } from "./busca/route";
import { GET as deezer } from "./deezer/route";

const req = (rota: string, query: string) => new Request(`http://x/api/musicas/${rota}?${query}`);

beforeEach(() => {
  vi.clearAllMocks();
  usuarioAtual.mockResolvedValue({ id: 1 });
});

describe("GET /api/musicas/busca", () => {
  it("sem sessão = 401 e não busca", async () => {
    usuarioAtual.mockResolvedValue(null);
    const r = await busca(req("busca", "q=bondade"));
    expect(r.status).toBe(401);
    expect(buscarMusicas).not.toHaveBeenCalled();
  });
  it("com sessão = 200 { sugestoes }", async () => {
    buscarMusicas.mockResolvedValue([{ titulo: "A" }]);
    const r = await busca(req("busca", "q=bondade"));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ sugestoes: [{ titulo: "A" }] });
    expect(buscarMusicas).toHaveBeenCalledWith("bondade");
  });
  it("q ausente = lista vazia", async () => {
    buscarMusicas.mockResolvedValue([]);
    const r = await busca(req("busca", ""));
    expect(await r.json()).toEqual({ sugestoes: [] });
  });
});

describe("GET /api/musicas/deezer", () => {
  it("sem sessão = 401", async () => {
    usuarioAtual.mockResolvedValue(null);
    expect((await deezer(req("deezer", "isrc=BRABC2400001"))).status).toBe(401);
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
