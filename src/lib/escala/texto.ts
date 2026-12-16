import { formatInTimeZone } from "date-fns-tz";
import { FUSO } from "@/lib/recorrencia";
import type { CultoDaEscala, LinhaEscala } from "@/lib/relatorio/escala-do-mes";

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

const ROTULO: Record<Exclude<LinhaEscala["situacao"], "aberta">, string> = { confirmado: "confirmado", aguardando: "aguardando" };

function linhaDoTexto(l: LinhaEscala): string {
  if (l.situacao === "aberta") return `• ${l.funcao}: vaga aberta`;
  return `• ${l.funcao}: ${l.nome} (${ROTULO[l.situacao]})`;
}

/** Escala do mês para colar no WhatsApp: situação de cada pessoa, vagas abertas e cultos sem escala. Sem culto devolve "". */
export function textoEscalaDoMes(ministerio: string, mesExtenso: string, cultos: CultoDaEscala[]): string {
  if (cultos.length === 0) return "";
  const blocos = cultos.map((c) => {
    const [, mes, dia] = c.data.split("-");
    const corpo =
      c.situacao === "publicada" ? c.linhas.map(linhaDoTexto) : [c.situacao === "montagem" ? "• Escala em montagem" : "• Sem escala"];
    return [`*${dia}/${mes} · ${c.titulo}*`, ...corpo].join("\n");
  });
  return [`*Escala ${ministerio} — ${mesExtenso}*`, ...blocos].join("\n\n");
}

/** Link wa.me que abre o WhatsApp com o texto pronto (o usuário escolhe o contato ou grupo). */
export function linkWhatsApp(texto: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}
