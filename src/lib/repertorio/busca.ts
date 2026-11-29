import { validarLink } from "./links";

export type Sugestao = {
  titulo: string;
  artista: string;
  capa: string | null;
  isrc: string | null;
  links: { provedor: "spotify" | "deezer"; url: string }[];
};

const LIMITE = 8;
const TIMEOUT_MS = 3000;
const CACHE_MS = 10 * 60 * 1000;
const CACHE_MAX = 200;
const MARGEM_TOKEN_MS = 60_000;

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const texto = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function capaHttps(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    return new URL(v).protocol === "https:" ? v : null;
  } catch {
    return null;
  }
}

// Cache e token vivem na instância (serverless): servem de economia, não de garantia.
const cache = new Map<string, { em: number; dados: Sugestao[] }>();
type Token = { token: string; expira: number };
let tokenPronto: Token | null = null;
let tokenEmVoo: Promise<Token> | null = null;
const ISRC = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/;

/** Zera cache e token (testes). */
export function limparEstadoBusca() {
  cache.clear();
  tokenPronto = null;
  tokenEmVoo = null;
}

async function obterJson(url: string, init: RequestInit = {}): Promise<unknown> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function tokenSpotify(id: string, segredo: string): Promise<Token> {
  if (tokenPronto && tokenPronto.expira > Date.now()) return Promise.resolve(tokenPronto);
  // Chamadas simultâneas reaproveitam o mesmo POST em voo.
  if (tokenEmVoo) return tokenEmVoo;
  const p = (async () => {
    const dados = (await obterJson("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${id}:${segredo}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    })) as { access_token?: unknown; expires_in?: unknown };
    if (typeof dados.access_token !== "string") throw new Error("token inválido");
    const seg = typeof dados.expires_in === "number" ? dados.expires_in : 3600;
    return { token: dados.access_token, expira: Date.now() + seg * 1000 - MARGEM_TOKEN_MS };
  })();
  tokenEmVoo = p;
  // Falha não fica guardada.
  p.then(
    (t) => {
      tokenPronto = t;
    },
    () => {},
  ).finally(() => {
    if (tokenEmVoo === p) tokenEmVoo = null;
  });
  return p;
}

type ItemSpotify = {
  name?: unknown;
  artists?: { name?: unknown }[];
  external_urls?: { spotify?: unknown };
  external_ids?: { isrc?: unknown };
  album?: { images?: { url?: unknown; width?: unknown }[] };
};

function menorImagem(imagens: { url?: unknown; width?: unknown }[] | undefined) {
  const validas = (imagens ?? []).filter((i) => capaHttps(i.url));
  validas.sort((a, b) => (Number(a.width) || Infinity) - (Number(b.width) || Infinity));
  return capaHttps(validas[0]?.url);
}

function linkValido(provedor: "spotify" | "deezer", url: unknown) {
  if (typeof url !== "string") return null;
  const v = validarLink(provedor, url);
  return v.ok ? v.url : null;
}

/** Spotify: lista ou `null` quando falha (erro, 401, 429, timeout). */
async function buscarSpotify(q: string): Promise<Sugestao[] | null> {
  const id = process.env.SPOTIFY_CLIENT_ID;
  const segredo = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !segredo) return null;
  try {
    const { token } = await tokenSpotify(id, segredo);
    const dados = (await obterJson(
      `https://api.spotify.com/v1/search?type=track&limit=${LIMITE}&market=BR&q=${encodeURIComponent(q)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    )) as { tracks?: { items?: ItemSpotify[] } };
    const itens = dados.tracks?.items;
    if (!Array.isArray(itens)) return null;
    return itens.map((i) => {
      const url = linkValido("spotify", i.external_urls?.spotify);
      const isrc = texto(i.external_ids?.isrc, 20).toUpperCase();
      return {
        titulo: texto(i.name),
        artista: texto(i.artists?.[0]?.name),
        capa: menorImagem(i.album?.images),
        isrc: ISRC.test(isrc) ? isrc : null,
        links: url ? [{ provedor: "spotify" as const, url }] : [],
      };
    });
  } catch (e) {
    // Token revogado: descarta para a próxima busca pedir outro.
    if ((e as Error).message === "HTTP 401") tokenPronto = null;
    return null;
  }
}

type ItemDeezer = {
  title?: unknown;
  link?: unknown;
  artist?: { name?: unknown };
  album?: { cover_small?: unknown };
};

/** Deezer: lista ou `null` quando falha. A API devolve 200 com `{ error }` em alguns erros (ex.: limite). */
async function buscarDeezer(q: string): Promise<Sugestao[] | null> {
  try {
    const dados = (await obterJson(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=${LIMITE}`)) as {
      data?: ItemDeezer[];
      error?: unknown;
    };
    if (dados.error || !Array.isArray(dados.data)) return null;
    return dados.data.map((i) => {
      const url = linkValido("deezer", i.link);
      return {
        titulo: texto(i.title),
        artista: texto(i.artist?.name),
        capa: capaHttps(i.album?.cover_small),
        isrc: null,
        links: url ? [{ provedor: "deezer" as const, url }] : [],
      };
    });
  } catch {
    return null;
  }
}

function limpar(lista: Sugestao[]): Sugestao[] {
  const vistos = new Set<string>();
  return lista
    .filter((s) => {
      if (!s.titulo) return false;
      const chave = `${normalizar(s.titulo)}|${normalizar(s.artista)}`;
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    })
    .slice(0, LIMITE);
}

/** Sugestões de música para o título digitado. Spotify primeiro (se houver chave); falha dele cai para o Deezer. */
export async function buscarMusicas(entrada: string): Promise<Sugestao[]> {
  const q = entrada.trim();
  if (q.length < 3 || q.length > 100) return [];
  const chave = normalizar(q);
  const guardado = cache.get(chave);
  if (guardado && Date.now() - guardado.em < CACHE_MS) return guardado.dados;

  const lista = (await buscarSpotify(q)) ?? (await buscarDeezer(q));
  if (!lista) return []; // falha não entra no cache
  const dados = limpar(lista);
  cache.delete(chave);
  cache.set(chave, { em: Date.now(), dados });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return dados;
}

/** Link da faixa no Deezer a partir do ISRC; `null` se não achar, falhar ou não validar. */
export async function linkDeezerPorIsrc(isrc: string): Promise<string | null> {
  try {
    const dados = (await obterJson(`https://api.deezer.com/track/isrc:${encodeURIComponent(isrc)}`)) as {
      error?: unknown;
      link?: unknown;
    };
    if (dados.error) return null;
    return linkValido("deezer", dados.link);
  } catch {
    return null;
  }
}
