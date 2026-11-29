/** Livros da Bíblia em pt-BR e leitura de referências como as que chegam no WhatsApp. Puro, sem rede. */

export interface Livro {
  nome: string;
  capitulos: number;
  /** Nomes e abreviações aceitos, sem acento, em minúsculas e sem o número do livro. */
  apelidos: string[];
}

const livro = (nome: string, capitulos: number, apelidos = ""): Livro => ({
  nome,
  capitulos,
  apelidos: [semAcento(nome.replace(/^[1-3] /, "").toLowerCase()), ...(apelidos ? apelidos.split(",") : [])],
});

function semAcento(s: string) {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

export const LIVROS: Livro[] = [
  livro("Gênesis", 50, "gn,gen"),
  livro("Êxodo", 40, "ex,exo"),
  livro("Levítico", 27, "lv,lev"),
  livro("Números", 36, "nm,num"),
  livro("Deuteronômio", 34, "dt,deut"),
  livro("Josué", 24, "js,jos"),
  livro("Juízes", 21, "jz,jui"),
  livro("Rute", 4, "rt"),
  livro("1 Samuel", 31, "sm,sam"),
  livro("2 Samuel", 24, "sm,sam"),
  livro("1 Reis", 22, "rs"),
  livro("2 Reis", 25, "rs"),
  livro("1 Crônicas", 29, "cr,cro"),
  livro("2 Crônicas", 36, "cr,cro"),
  livro("Esdras", 10, "ed,esd"),
  livro("Neemias", 13, "ne"),
  livro("Ester", 10, "et,est"),
  // "jo" sem acento é João: Jó entra só como "job" (e como "jó", tratado em `acharLivro`).
  { nome: "Jó", capitulos: 42, apelidos: ["job"] },
  livro("Salmos", 150, "salmo,sl,sal"),
  livro("Provérbios", 31, "pv,prov"),
  livro("Eclesiastes", 12, "ec,ecl"),
  livro("Cânticos", 8, "ct,cantares,cantico dos canticos,cantares de salomao"),
  livro("Isaías", 66, "is,isa"),
  livro("Jeremias", 52, "jr,jer"),
  livro("Lamentações", 5, "lm,lam"),
  livro("Ezequiel", 48, "ez,eze"),
  livro("Daniel", 12, "dn,dan"),
  livro("Oseias", 14, "os"),
  livro("Joel", 3, "jl"),
  livro("Amós", 9, "am"),
  livro("Obadias", 1, "ob"),
  livro("Jonas", 4, "jn"),
  livro("Miqueias", 7, "mq"),
  livro("Naum", 3, "na"),
  livro("Habacuque", 3, "hc,hab"),
  livro("Sofonias", 3, "sf"),
  livro("Ageu", 2, "ag"),
  livro("Zacarias", 14, "zc"),
  livro("Malaquias", 4, "ml"),
  livro("Mateus", 28, "mt,mat"),
  livro("Marcos", 16, "mc,mr"),
  livro("Lucas", 24, "lc,luc"),
  livro("João", 21, "jo"),
  livro("Atos", 28, "at,atos dos apostolos"),
  livro("Romanos", 16, "rm,rom"),
  livro("1 Coríntios", 16, "co,cor"),
  livro("2 Coríntios", 13, "co,cor"),
  livro("Gálatas", 6, "gl,gal"),
  livro("Efésios", 6, "ef"),
  livro("Filipenses", 4, "fp,fl,fil"),
  livro("Colossenses", 4, "cl,col"),
  livro("1 Tessalonicenses", 5, "ts,tes"),
  livro("2 Tessalonicenses", 3, "ts,tes"),
  livro("1 Timóteo", 6, "tm,tim"),
  livro("2 Timóteo", 4, "tm,tim"),
  livro("Tito", 3, "tt"),
  livro("Filemom", 1, "fm,flm,filemon"),
  livro("Hebreus", 13, "hb,heb"),
  livro("Tiago", 5, "tg"),
  livro("1 Pedro", 5, "pe,pd"),
  livro("2 Pedro", 3, "pe,pd"),
  livro("1 João", 5, "jo"),
  livro("2 João", 1, "jo"),
  livro("3 João", 1, "jo"),
  livro("Judas", 1, "jd"),
  livro("Apocalipse", 22, "ap,apoc"),
];

const ROMANOS = ["i", "ii", "iii"];

const POR_APELIDO = new Map<string, Livro>(
  LIVROS.flatMap((l) => {
    const n = /^([1-3]) /.exec(l.nome)?.[1];
    return l.apelidos.flatMap((a) =>
      (n ? [`${n} ${a}`, `${n}${a}`, `${ROMANOS[Number(n) - 1]} ${a}`] : [a]).map((chave) => [chave, l] as const),
    );
  }),
);

export const VERSOES = ["NVI", "ARA", "ARC", "NAA", "NVT", "ACF", "NTLH", "KJA"] as const;
export type Versao = (typeof VERSOES)[number];

export interface Referencia {
  livro: string;
  capitulo: number;
  /** "14", "1-3", "1-3,5"; nulo = capítulo inteiro. */
  versiculos: string | null;
  versao: string | null;
}

function acharLivro(texto: string): Livro | undefined {
  const nome = texto.toLowerCase().trim().replace(/\s+/g, " ");
  if (nome === "jó") return LIVROS.find((l) => l.nome === "Jó");
  return POR_APELIDO.get(semAcento(nome));
}

/** Só o formato (números ≥ 1, intervalo crescente, lista com vírgula); não confere contra o capítulo. */
function lerVersiculos(texto: string): string | null {
  const limpo = texto.trim().replace(/\s*([-,])\s*/g, "$1");
  if (!/^\d{1,3}(-\d{1,3})?(,\d{1,3}(-\d{1,3})?)*$/.test(limpo)) return null;
  const partes = limpo.split(",").map((p) => p.split("-").map(Number));
  if (partes.some(([a, b]) => a < 1 || (b !== undefined && b <= a))) return null;
  return partes.map((p) => p.join("-")).join(",");
}

/** livro · capítulo · versículos opcionais (":" ou ".") · versão opcional no fim. */
const REFERENCIA = /^(\s*(?:[1-3]\s*)?[^\d:.]+?)\.?\s*(\d{1,3})(?:\s*[:.]\s*(\d[\d\s,-]*?))?(?:\s+([a-z]+))?$/i;

export function interpretarReferencia(texto: string): Referencia | null {
  const m = REFERENCIA.exec(texto.normalize("NFC").replace(/[–—]/g, "-").trim());
  if (!m) return null;
  const [, nome, cap, vers, sigla] = m;
  const achado = acharLivro(nome);
  const capitulo = Number(cap);
  if (!achado || capitulo < 1 || capitulo > achado.capitulos) return null;
  const versiculos = vers === undefined ? null : lerVersiculos(vers);
  if (vers !== undefined && versiculos === null) return null;
  const versao = sigla?.toUpperCase() ?? null;
  if (versao && !(VERSOES as readonly string[]).includes(versao)) return null;
  return { livro: achado.nome, capitulo, versiculos, versao };
}

export function formatarReferencia(p: Referencia): string {
  return `${p.livro} ${p.capitulo}${p.versiculos ? `:${p.versiculos}` : ""}${p.versao ? ` (${p.versao})` : ""}`;
}
