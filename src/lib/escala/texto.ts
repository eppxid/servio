import { formatInTimeZone } from "date-fns-tz";
import { FUSO } from "@/lib/recorrencia";
import type { RelatorioDoMes } from "@/lib/relatorio/funcoes";

/** Texto da escala para colar no WhatsApp. */
export function textoEscala(
  evento: { titulo: string; inicio: Date },
  ministerio: string,
  itens: readonly { funcao: string; nome: string | null }[],
): string {
  const quando = formatInTimeZone(evento.inicio, FUSO, "dd/MM 'às' HH:mm");
  const linhas = itens.map((i) => `• ${i.funcao}: ${i.nome ?? "(vago)"}`);
  return [`*Escala ${ministerio}*`, `${evento.titulo} — ${quando}`, "", ...linhas].join("\n");
}

/** Escala do mês para colar no WhatsApp. Rascunho fica fora; sem culto publicado devolve "". */
export function textoEscalaDoMes(ministerio: string, mesExtenso: string, cultos: RelatorioDoMes["cultos"]): string {
  const publicados = cultos.filter((c) => c.publicada);
  if (publicados.length === 0) return "";
  const blocos = publicados.map((c) => {
    const [, mes, dia] = c.data.split("-");
    const linhas = c.funcoes.map((f) => `• ${f.funcao}: ${f.pessoas.join(", ")}`);
    return [`*${dia}/${mes} · ${c.titulo}*`, ...linhas].join("\n");
  });
  return [`*Escala ${ministerio} — ${mesExtenso}*`, ...blocos].join("\n\n");
}

/** Link wa.me que abre o WhatsApp com o texto pronto (o usuário escolhe o contato ou grupo). */
export function linkWhatsApp(texto: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}
