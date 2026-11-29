import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buscarMusicas, limparEstadoBusca, linkDeezerPorIsrc } from "./busca";

const json = (corpo: unknown, status = 200) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => corpo } as Response);

const deezerItem = (id: number, title: string, artist = "Artista", extra: object = {}) => ({
  id,
  title,
  link: `https://www.deezer.com/track/${id}`,
  artist: { name: artist },
  album: { cover_small: `https://e-cdns-images.dzcdn.net/${id}.jpg` },
  ...extra,
});

const spotifyItem = (id: string, name: string, extra: object = {}) => ({
  name,
  artists: [{ name: "Artista S" }],
  external_urls: { spotify: `https://open.spotify.com/track/${id}` },
  external_ids: { isrc: "BRABC2400001" },
  album: {
    images: [
      { url: "https://i.scdn.co/grande", width: 640 },
      { url: "https://i.scdn.co/pequena", width: 64 },
    ],
  },
  ...extra,
});

let chamadas: string[];
let fetchFalso: ReturnType<typeof vi.fn>;

function simular(rota: (url: string, init?: RequestInit) => Promise<Response>) {
  fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push(url);
    return rota(url, init);
  });
  vi.stubGlobal("fetch", fetchFalso);
}

beforeEach(() => {
  chamadas = [];
  limparEstadoBusca();
  vi.stubEnv("SPOTIFY_CLIENT_ID", "");
  vi.stubEnv("SPOTIFY_CLIENT_SECRET", "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("buscarMusicas sem chave do Spotify", () => {
  it("usa só o Deezer e devolve o link do Deezer", async () => {
    simular(() => json({ data: [deezerItem(1, "Bondade de Deus", "Isaias Saad")] }));
    const r = await buscarMusicas("Bondade de Deus");
    expect(r).toEqual([
      {
        titulo: "Bondade de Deus",
        artista: "Isaias Saad",
        capa: "https://e-cdns-images.dzcdn.net/1.jpg",
        isrc: null,
        links: [{ provedor: "deezer", url: "https://www.deezer.com/track/1" }],
      },
    ]);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]).toContain("https://api.deezer.com/search?q=Bondade%20de%20Deus&limit=8");
  });

  it("q com menos de 3 letras ou mais de 100 não chama a rede", async () => {
    simular(() => json({ data: [] }));
    expect(await buscarMusicas("ab")).toEqual([]);
    expect(await buscarMusicas("  a  ")).toEqual([]);
    expect(await buscarMusicas("x".repeat(101))).toEqual([]);
    expect(chamadas).toHaveLength(0);
  });

  it("descarta URL fora do domínio, mas mantém a sugestão sem link", async () => {
    simular(() =>
      json({ data: [deezerItem(1, "Música A", "X", { link: "https://malicioso.example/track/1" })] }),
    );
    const r = await buscarMusicas("musica a");
    expect(r).toHaveLength(1);
    expect(r[0].links).toEqual([]);
  });

  it("sem título sai; sem artista = vazio; sem capa = null; duplicata sai; trunca em 200", async () => {
    simular(() =>
      json({
        data: [
          deezerItem(1, ""),
          deezerItem(2, "Oceanos", "Hillsong", { album: {} }),
          deezerItem(3, "OCEANOS", "hillsong"),
          { id: 4, title: "Sem Artista", link: "https://www.deezer.com/track/4" },
          deezerItem(5, "T".repeat(300)),
        ],
      }),
    );
    const r = await buscarMusicas("oceanos");
    expect(r.map((s) => s.titulo)).toEqual(["Oceanos", "Sem Artista", "T".repeat(200)]);
    expect(r[0].capa).toBeNull();
    expect(r[1].artista).toBe("");
  });

  it("q com acento e & vai codificada na URL real", async () => {
    simular(() => json({ data: [] }));
    await buscarMusicas("Louvor & Adoração");
    expect(chamadas[0]).toContain(`q=${encodeURIComponent("Louvor & Adoração")}`);
  });

  it("cache por q normalizado: segunda busca (outro acento/caixa) não chama a rede", async () => {
    simular(() => json({ data: [deezerItem(1, "Adoração")] }));
    await buscarMusicas("Adoração");
    const r = await buscarMusicas("  ADORACAO ");
    expect(r).toHaveLength(1);
    expect(chamadas).toHaveLength(1);
  });

  it("cacheia resposta 200 sem itens", async () => {
    simular(() => json({ data: [] }));
    await buscarMusicas("nada aqui");
    await buscarMusicas("nada aqui");
    expect(chamadas).toHaveLength(1);
  });

  it("falha do Deezer (erro, 429, { error }) = [] e não entra no cache", async () => {
    simular(() => json({}, 429));
    expect(await buscarMusicas("falha um")).toEqual([]);
    simular(() => json({ error: { type: "Exception" } }));
    expect(await buscarMusicas("falha um")).toEqual([]);
    simular(() => Promise.reject(new Error("timeout")));
    expect(await buscarMusicas("falha um")).toEqual([]);
    simular(() => json({ data: [deezerItem(9, "Falha Um")] }));
    expect(await buscarMusicas("falha um")).toHaveLength(1);
  });

  it("descarta a entrada mais antiga acima de 200", async () => {
    simular(() => json({ data: [] }));
    for (let i = 0; i < 201; i++) await buscarMusicas(`busca ${i}`);
    expect(chamadas).toHaveLength(201);
    await buscarMusicas("busca 200"); // ainda no cache
    expect(chamadas).toHaveLength(201);
    await buscarMusicas("busca 0"); // foi descartada
    expect(chamadas).toHaveLength(202);
  });
});

describe("buscarMusicas com chave do Spotify", () => {
  const rotaSpotify = (itens: unknown[]) => (url: string) => {
    if (url.startsWith("https://accounts.spotify.com/api/token"))
      return json({ access_token: "tok", expires_in: 3600 });
    if (url.startsWith("https://api.spotify.com/v1/search")) return json({ tracks: { items: itens } });
    return json({ data: [deezerItem(1, "Deezer")] });
  };

  beforeEach(() => {
    vi.stubEnv("SPOTIFY_CLIENT_ID", "id");
    vi.stubEnv("SPOTIFY_CLIENT_SECRET", "segredo");
  });

  it("usa o Spotify (menor capa, ISRC) e não chama o Deezer; reaproveita o token na segunda busca", async () => {
    simular(rotaSpotify([spotifyItem("abc", "Bondade de Deus")]));
    const r = await buscarMusicas("bondade de deus");
    expect(r).toEqual([
      {
        titulo: "Bondade de Deus",
        artista: "Artista S",
        capa: "https://i.scdn.co/pequena",
        isrc: "BRABC2400001",
        links: [{ provedor: "spotify", url: "https://open.spotify.com/track/abc" }],
      },
    ]);
    await buscarMusicas("outra busca");
    expect(chamadas.filter((u) => u.includes("/api/token"))).toHaveLength(1);
    expect(chamadas.filter((u) => u.includes("api.spotify.com"))).toHaveLength(2);
    expect(chamadas.some((u) => u.includes("deezer.com"))).toBe(false);
    const busca = chamadas.find((u) => u.includes("api.spotify.com"))!;
    expect(busca).toContain("type=track&limit=8&market=BR&q=bondade%20de%20deus");
  });

  it("buscas simultâneas fazem um só POST de token", async () => {
    simular(rotaSpotify([spotifyItem("abc", "Uma")]));
    await Promise.all([buscarMusicas("busca a"), buscarMusicas("busca b")]);
    expect(chamadas.filter((u) => u.includes("/api/token"))).toHaveLength(1);
  });

  it("artists vazio = artista vazio; sem capa = null", async () => {
    simular(rotaSpotify([spotifyItem("abc", "Solo", { artists: [], album: {} })]));
    const [s] = await buscarMusicas("solo");
    expect(s.artista).toBe("");
    expect(s.capa).toBeNull();
  });

  it("Spotify 429 cai para o Deezer", async () => {
    simular((url) => (url.includes("api.spotify.com") ? json({}, 429) : rotaSpotify([])(url)));
    const r = await buscarMusicas("cai pro deezer");
    expect(r[0].links[0].provedor).toBe("deezer");
  });

  it("Spotify com timeout cai para o Deezer", async () => {
    simular((url) =>
      url.includes("api.spotify.com") ? Promise.reject(new DOMException("t", "TimeoutError")) : rotaSpotify([])(url),
    );
    const r = await buscarMusicas("timeout aqui");
    expect(r[0].links[0].provedor).toBe("deezer");
  });

  it("falha do token não fica guardada", async () => {
    let n = 0;
    simular((url) => {
      if (url.includes("/api/token")) return ++n === 1 ? json({}, 401) : json({ access_token: "t", expires_in: 3600 });
      return rotaSpotify([spotifyItem("abc", "Volta")])(url);
    });
    expect((await buscarMusicas("primeira"))[0].links[0].provedor).toBe("deezer");
    expect((await buscarMusicas("segunda"))[0].links[0].provedor).toBe("spotify");
  });

  it("Spotify e Deezer falham = []", async () => {
    simular(() => json({}, 500));
    expect(await buscarMusicas("tudo falha")).toEqual([]);
  });
});

describe("linkDeezerPorIsrc", () => {
  it("devolve o link validado", async () => {
    simular(() => json({ link: "https://www.deezer.com/track/77" }));
    expect(await linkDeezerPorIsrc("BRABC2400001")).toBe("https://www.deezer.com/track/77");
    expect(chamadas[0]).toBe("https://api.deezer.com/track/isrc:BRABC2400001");
  });
  it("{ error }, falha ou domínio errado = null", async () => {
    simular(() => json({ error: { code: 800 } }));
    expect(await linkDeezerPorIsrc("BRABC2400001")).toBeNull();
    simular(() => Promise.reject(new Error("x")));
    expect(await linkDeezerPorIsrc("BRABC2400001")).toBeNull();
    simular(() => json({ link: "https://outro.example/track/1" }));
    expect(await linkDeezerPorIsrc("BRABC2400001")).toBeNull();
  });
});
