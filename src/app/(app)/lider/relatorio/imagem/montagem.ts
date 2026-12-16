import type { CultoDaEscala } from "@/lib/relatorio/escala-do-mes";

export const MEDIDAS = {
  largura: 1080,
  teto: 4800,
  titulo: 220,
  /** Cabeçalho do culto mais o respiro abaixo dele; também a altura das linhas de aviso. */
  culto: 70,
  funcao: 48,
} as const;

/** Culto sem linhas (em montagem ou sem escala) ocupa 1 linha de aviso. */
export const alturaDoCulto = (c: CultoDaEscala) => MEDIDAS.culto + MEDIDAS.funcao * Math.max(1, c.linhas.length);
const somar = (cultos: CultoDaEscala[]) => cultos.reduce((total, c) => total + alturaDoCulto(c), 0);

/** Cultos que cabem na imagem, quantos ficaram de fora e a altura final (até o teto). */
export function montarImagem(todos: CultoDaEscala[]): { cultos: CultoDaEscala[]; restantes: number; altura: number } {
  const { teto, titulo, culto, funcao } = MEDIDAS;
  if (todos.length === 0) return { cultos: [], restantes: 0, altura: titulo + culto };
  if (titulo + somar(todos) <= teto) return { cultos: todos, restantes: 0, altura: titulo + somar(todos) };

  // Com mais de um culto, guarda o espaço da linha "+N cultos no app" dentro do teto.
  let livre = teto - titulo - (todos.length > 1 ? culto : 0);
  const cultos: CultoDaEscala[] = [];
  for (const c of todos) {
    if (alturaDoCulto(c) > livre) break;
    cultos.push(c);
    livre -= alturaDoCulto(c);
  }
  if (cultos.length === 0) {
    const [primeiro] = todos;
    cultos.push({ ...primeiro, linhas: primeiro.linhas.slice(0, Math.floor((livre - culto) / funcao)) });
  }
  const restantes = todos.length - cultos.length;
  return { cultos, restantes, altura: titulo + somar(cultos) + (restantes > 0 ? culto : 0) };
}
