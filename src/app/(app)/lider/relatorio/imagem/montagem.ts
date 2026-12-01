import type { RelatorioDoMes } from "@/lib/relatorio/funcoes";

export const MEDIDAS = {
  largura: 1080,
  teto: 2400,
  titulo: 220,
  /** Cabeçalho do culto mais o respiro abaixo dele; também a altura das linhas de aviso. */
  culto: 70,
  funcao: 48,
} as const;

type Culto = RelatorioDoMes["cultos"][number];

export const alturaDoCulto = (c: Culto) => MEDIDAS.culto + MEDIDAS.funcao * c.funcoes.length;
const somar = (cultos: Culto[]) => cultos.reduce((total, c) => total + alturaDoCulto(c), 0);

/** Cultos publicados que cabem na imagem, quantos ficaram de fora e a altura final (até o teto). */
export function montarImagem(todos: Culto[]): { cultos: Culto[]; restantes: number; altura: number } {
  const { teto, titulo, culto, funcao } = MEDIDAS;
  const publicados = todos.filter((c) => c.publicada);
  if (publicados.length === 0) return { cultos: [], restantes: 0, altura: titulo + culto };
  if (titulo + somar(publicados) <= teto) return { cultos: publicados, restantes: 0, altura: titulo + somar(publicados) };

  // Com mais de um culto, guarda o espaço da linha "+N cultos no app" dentro do teto.
  let livre = teto - titulo - (publicados.length > 1 ? culto : 0);
  const cultos: Culto[] = [];
  for (const c of publicados) {
    if (alturaDoCulto(c) > livre) break;
    cultos.push(c);
    livre -= alturaDoCulto(c);
  }
  if (cultos.length === 0) {
    const [primeiro] = publicados;
    cultos.push({ ...primeiro, funcoes: primeiro.funcoes.slice(0, Math.floor((livre - culto) / funcao)) });
  }
  const restantes = publicados.length - cultos.length;
  return { cultos, restantes, altura: titulo + somar(cultos) + (restantes > 0 ? culto : 0) };
}
