import { formatInTimeZone } from "date-fns-tz";
import { FUSO } from "@/lib/recorrencia";

export const DIAS_SEM_ESCALA = 60;
const DIA_MS = 24 * 60 * 60 * 1000;

export interface ItemLinha {
  escalaStatus: "rascunho" | "publicada";
  eventoId: number;
  eventoInicio: Date;
  titulo: string;
  funcaoId: number;
  funcaoNome: string;
  ministerioId: number;
  ministerioNome: string;
  usuarioId: number | null;
  usuarioNome: string | null;
  status: "pendente" | "confirmado" | "recusado";
  checkinEm: Date | null;
}

export interface EscalaLinha {
  status: "rascunho" | "publicada";
}

export interface TrocaLinha {
  status: "aberta" | "aceita" | "aprovada" | "recusada";
}

export interface VoluntarioLinha {
  usuarioId: number;
  nome: string;
  /** Início do evento mais recente em que a pessoa foi escalada (qualquer período). */
  ultimaEscala: Date | null;
}

export interface Indicadores {
  escalasPublicadas: number;
  taxaConfirmacao: number;
  taxaPresenca: number;
  trocasPedidas: number;
  trocasAprovadas: number;
  voluntariosAprovados: number;
  voluntariosSemEscala: number;
}

export interface LinhaVoluntario {
  usuarioId: number;
  nome: string;
  total: number;
  confirmadas: number;
  presencas: number;
  recusas: number;
}

export interface LinhaVaga {
  eventoId: number;
  titulo: string;
  quando: Date;
  ministerioId: number;
  ministerio: string;
  funcaoId: number;
  funcao: string;
}

export interface EtiquetaVaga {
  funcaoId: number;
  funcao: string;
  ministerio: string;
  qtd: number;
}

export interface ItemCulto {
  eventoId: number;
  titulo: string;
  quando: Date;
  faltam: number;
  etiquetas: EtiquetaVaga[];
}

export interface PontoPresenca {
  mes: string;
  confirmados: number;
  presentes: number;
}

/** Divisão que devolve 0 quando o divisor é 0. */
export function razao(parte: number, total: number): number {
  return total === 0 ? 0 : parte / total;
}

/** Itens de escalas publicadas com voluntário atribuído. */
function itensValidos(itens: ItemLinha[]): ItemLinha[] {
  return itens.filter((i) => i.escalaStatus === "publicada" && i.usuarioId !== null);
}

/** Confirmados de eventos que já passaram: base da taxa de presença. */
function confirmadosPassados(itens: ItemLinha[], agora: Date): ItemLinha[] {
  return itensValidos(itens).filter((i) => i.status === "confirmado" && i.eventoInicio < agora);
}

export function taxaConfirmacao(itens: ItemLinha[]): number {
  const validos = itensValidos(itens);
  return razao(validos.filter((i) => i.status === "confirmado").length, validos.length);
}

export function taxaPresenca(itens: ItemLinha[], agora: Date): number {
  const base = confirmadosPassados(itens, agora);
  return razao(base.filter((i) => i.checkinEm !== null).length, base.length);
}

export function voluntariosSemEscala(voluntarios: VoluntarioLinha[], agora: Date): number {
  const limite = agora.getTime() - DIAS_SEM_ESCALA * DIA_MS;
  return voluntarios.filter((v) => v.ultimaEscala === null || v.ultimaEscala.getTime() < limite).length;
}

export function calcularIndicadores(
  entrada: { itens: ItemLinha[]; escalas: EscalaLinha[]; trocas: TrocaLinha[]; voluntarios: VoluntarioLinha[] },
  agora: Date,
): Indicadores {
  return {
    escalasPublicadas: entrada.escalas.filter((e) => e.status === "publicada").length,
    taxaConfirmacao: taxaConfirmacao(entrada.itens),
    taxaPresenca: taxaPresenca(entrada.itens, agora),
    trocasPedidas: entrada.trocas.length,
    trocasAprovadas: entrada.trocas.filter((t) => t.status === "aprovada").length,
    voluntariosAprovados: entrada.voluntarios.length,
    voluntariosSemEscala: voluntariosSemEscala(entrada.voluntarios, agora),
  };
}

/** Escalas por voluntário em ordem decrescente de total (empate: nome). */
export function escalasPorVoluntario(itens: ItemLinha[], agora: Date): LinhaVoluntario[] {
  const mapa = new Map<number, LinhaVoluntario>();
  for (const i of itensValidos(itens)) {
    const id = i.usuarioId as number;
    const l = mapa.get(id) ?? {
      usuarioId: id,
      nome: i.usuarioNome ?? "",
      total: 0,
      confirmadas: 0,
      presencas: 0,
      recusas: 0,
    };
    l.total++;
    if (i.status === "confirmado") l.confirmadas++;
    if (i.status === "recusado") l.recusas++;
    if (i.status === "confirmado" && i.eventoInicio < agora && i.checkinEm) l.presencas++;
    mapa.set(id, l);
  }
  return [...mapa.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Vagas sem voluntário (ou com recusa) de agora até 30 dias à frente. */
export function vagasAbertas(itens: ItemLinha[], agora: Date, dias = 30): LinhaVaga[] {
  const fim = agora.getTime() + dias * DIA_MS;
  return itens
    .filter(
      (i) =>
        (i.usuarioId === null || i.status === "recusado") &&
        i.eventoInicio >= agora &&
        i.eventoInicio.getTime() <= fim,
    )
    .sort((a, b) => a.eventoInicio.getTime() - b.eventoInicio.getTime())
    .map((i) => ({
      eventoId: i.eventoId,
      titulo: i.titulo,
      quando: i.eventoInicio,
      ministerioId: i.ministerioId,
      ministerio: i.ministerioNome,
      funcaoId: i.funcaoId,
      funcao: i.funcaoNome,
    }));
}

/** Presença por mês (fuso de São Paulo): confirmados de eventos passados e quantos fizeram check-in. */
export function presencaPorMes(itens: ItemLinha[], agora: Date): PontoPresenca[] {
  const mapa = new Map<string, PontoPresenca>();
  for (const i of confirmadosPassados(itens, agora)) {
    const mes = formatInTimeZone(i.eventoInicio, FUSO, "yyyy-MM");
    const p = mapa.get(mes) ?? { mes, confirmados: 0, presentes: 0 };
    p.confirmados++;
    if (i.checkinEm) p.presentes++;
    mapa.set(mes, p);
  }
  return [...mapa.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}

const cmp = (a: string, b: string) => a.localeCompare(b, "pt-BR");

/** Agrupa as vagas por culto; separa "próximos 7 dias" (dia civil em FUSO, hoje até hoje+6) de "depois". */
export function agruparVagasPorCulto(
  vagas: LinhaVaga[],
  agora: Date,
): { proximos7: ItemCulto[]; depois: ItemCulto[]; multiMinisterio: boolean } {
  const hoje = formatInTimeZone(agora, FUSO, "yyyy-MM-dd");
  const limite = new Date(new Date(`${hoje}T12:00:00Z`).getTime() + 6 * DIA_MS).toISOString().slice(0, 10);

  const cultos = new Map<number, ItemCulto & { porFuncao: Map<number, EtiquetaVaga> }>();
  for (const v of vagas) {
    const c = cultos.get(v.eventoId) ?? {
      eventoId: v.eventoId,
      titulo: v.titulo,
      quando: v.quando,
      faltam: 0,
      etiquetas: [],
      porFuncao: new Map(),
    };
    c.faltam++;
    const e = c.porFuncao.get(v.funcaoId) ?? {
      funcaoId: v.funcaoId,
      funcao: v.funcao,
      ministerio: v.ministerio,
      qtd: 0,
    };
    e.qtd++;
    c.porFuncao.set(v.funcaoId, e);
    cultos.set(v.eventoId, c);
  }

  const itens = [...cultos.values()]
    .map(({ porFuncao, ...c }) => ({
      ...c,
      etiquetas: [...porFuncao.values()].sort((a, b) => cmp(a.ministerio, b.ministerio) || cmp(a.funcao, b.funcao) || a.funcaoId - b.funcaoId),
    }))
    .sort((a, b) => a.quando.getTime() - b.quando.getTime() || a.eventoId - b.eventoId);

  const proximos7: ItemCulto[] = [];
  const depois: ItemCulto[] = [];
  for (const c of itens) {
    (formatInTimeZone(c.quando, FUSO, "yyyy-MM-dd") <= limite ? proximos7 : depois).push(c);
  }
  return { proximos7, depois, multiMinisterio: new Set(vagas.map((v) => v.ministerioId)).size >= 2 };
}

/** Link da vaga para a tela do culto; admin vê todos os ministérios. */
export function linkCulto(eventoId: number, papelGlobal: string): string {
  return `/lider/cultos/${eventoId}${papelGlobal === "admin" ? "?todos=1" : ""}`;
}
