/** Lógica pura do tutorial guiado (Tutorial.tsx). Sem DOM, exceto `movimentoReduzido`. */

export type Retangulo = { top: number; left: number; width: number; height: number };

/** Folga entre o alvo e a borda do recorte. */
export const FOLGA_RECORTE = 6;
/** Distância entre o recorte e o cartão. */
const DISTANCIA = 10;
/** Margem mínima do cartão até a borda da viewport (e até o rodapé). */
const MARGEM = 16;

const limitar = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));

/**
 * Posição (canto superior esquerdo, em px da viewport) do cartão: abaixo do alvo se couber, senão acima;
 * sem espaço nos dois lados, preso na borda de baixo (acima do rodapé). Sem alvo, no centro. Nunca sai da viewport.
 */
export function posicaoDoCartao(
  alvo: Retangulo | null,
  cartao: { w: number; h: number },
  viewport: { w: number; h: number; rodape: number },
): { x: number; y: number } {
  const xMax = Math.max(MARGEM, viewport.w - cartao.w - MARGEM);
  const limiteBaixo = viewport.h - viewport.rodape - MARGEM;
  const yMax = Math.max(MARGEM, limiteBaixo - cartao.h);

  if (!alvo) {
    return {
      x: limitar((viewport.w - cartao.w) / 2, MARGEM, xMax),
      y: limitar((viewport.h - viewport.rodape - cartao.h) / 2, MARGEM, yMax),
    };
  }

  const x = limitar(alvo.left + alvo.width / 2 - cartao.w / 2, MARGEM, xMax);
  const abaixo = alvo.top + alvo.height + FOLGA_RECORTE + DISTANCIA;
  if (abaixo + cartao.h <= limiteBaixo) return { x, y: Math.max(MARGEM, abaixo) };
  const acima = alvo.top - FOLGA_RECORTE - DISTANCIA - cartao.h;
  // Alvo abaixo da viewport (antes do scroll ou rolado para longe): limita para o cartão não sair da tela.
  if (acima >= MARGEM) return { x, y: Math.min(acima, yMax) };
  return { x, y: yMax };
}

function partes(caminho: string) {
  const url = new URL(caminho, "http://x");
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") || "/" : url.pathname;
  const pares = [...url.searchParams].map(([k, v]) => `${k}=${v}`).sort();
  return { pathname, pares };
}

/** Mesmo pathname (ignorando barra final e hash) e mesma query como conjunto de pares, sem ordem. */
export function mesmaRota(atual: string, destino: string): boolean {
  const a = partes(atual);
  const b = partes(destino);
  return a.pathname === b.pathname && a.pares.length === b.pares.length && a.pares.every((p, i) => p === b.pares[i]);
}

/** Índice salvo no localStorage: inteiro em [0, total-1]; qualquer outro valor vira 0. */
export function lerIndice(valor: string | null, total: number): number {
  if (valor === null || total <= 0 || !/^\d+$/.test(valor)) return 0;
  const n = Number(valor);
  return n <= total - 1 ? n : 0;
}

/** Mesma regra de `reduzido()` em src/components/app/navegar.ts (lá não é exportada). */
export function movimentoReduzido(): boolean {
  if (typeof document === "undefined") return false;
  return (
    document.documentElement.dataset.motion === "off" ||
    (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches)
  );
}
