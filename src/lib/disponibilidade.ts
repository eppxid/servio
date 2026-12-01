import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { folgasSemanais, indisponibilidades, membrosMinisterio, ministerios } from "@/db/schema";
import type { AnyDb } from "./auth-core";

/** Período de indisponibilidade de um usuário; datas no formato "YYYY-MM-DD". */
export interface Indisponibilidade {
  usuarioId: number;
  dataInicio: string;
  dataFim: string;
}

export type DataEntrada = Date | string;

const FUSO = "America/Sao_Paulo";
const formatoDia = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Converte Date (no fuso America/Sao_Paulo) ou "YYYY-MM-DD" em "YYYY-MM-DD". */
export function diaSaoPaulo(valor: DataEntrada): string {
  return typeof valor === "string" ? valor.slice(0, 10) : formatoDia.format(valor);
}

/**
 * Diz se o usuário tem indisponibilidade que se sobrepõe ao período [inicio, fim].
 * Compara por dia inteiro no fuso America/Sao_Paulo; os limites contam (inclusivo).
 * `fim` ausente = período de um dia só (o de `inicio`).
 */
export function estaIndisponivel(
  usuarioId: number,
  inicio: DataEntrada,
  fim: DataEntrada | null | undefined,
  lista: readonly Indisponibilidade[],
): boolean {
  const di = diaSaoPaulo(inicio);
  const df = fim ? diaSaoPaulo(fim) : di;
  return lista.some((i) => i.usuarioId === usuarioId && i.dataInicio <= df && i.dataFim >= di);
}

export const NOMES_DIA_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "toda quarta", "todo domingo". */
export function todaSemana(diaSemana: number): string {
  return `${diaSemana === 0 || diaSemana === 6 ? "todo" : "toda"} ${NOMES_DIA_SEMANA[diaSemana]}`;
}

/** Folga que se repete: 0 = domingo … 6 = sábado. */
export interface FolgaSemanal {
  usuarioId: number;
  diaSemana: number;
}

/** Um período de um dia para cada data de [di, df] ("YYYY-MM-DD") que cai numa folga semanal. */
export function expandirFolgasSemanais(folgas: readonly FolgaSemanal[], di: string, df: string): Indisponibilidade[] {
  if (folgas.length === 0 || df < di) return [];
  const [ano, mes, dia] = di.split("-").map(Number);
  const lista: Indisponibilidade[] = [];
  for (let n = 0; ; n++) {
    const data = new Date(Date.UTC(ano, mes - 1, dia + n));
    const iso = data.toISOString().slice(0, 10);
    if (iso > df) return lista;
    for (const f of folgas) {
      if (f.diaSemana === data.getUTCDay()) lista.push({ usuarioId: f.usuarioId, dataInicio: iso, dataFim: iso });
    }
  }
}

/** Dias das folgas semanais de `hoje` até um ano à frente, para os calendários do próprio usuário. */
export function diasDeFolgaSemanal(folgas: readonly FolgaSemanal[], hoje: string): string[] {
  const fim = new Date(`${hoje}T12:00:00Z`);
  fim.setUTCDate(fim.getUTCDate() + 365);
  return expandirFolgasSemanais(folgas, hoje, fim.toISOString().slice(0, 10)).map((i) => i.dataInicio);
}

/** Folgas semanais do próprio usuário, de domingo a sábado. */
export async function folgasSemanaisDoUsuario(
  usuario: { id: number; igrejaId: number },
  banco: AnyDb = db() as unknown as AnyDb,
): Promise<FolgaSemanal[]> {
  return banco
    .select({ usuarioId: folgasSemanais.usuarioId, diaSemana: folgasSemanais.diaSemana })
    .from(folgasSemanais)
    .where(and(eq(folgasSemanais.usuarioId, usuario.id), eq(folgasSemanais.igrejaId, usuario.igrejaId)))
    .orderBy(asc(folgasSemanais.diaSemana));
}

/**
 * Indisponibilidades (períodos e folgas semanais) dos membros aprovados do ministério que se
 * sobrepõem a [inicio, fim]. Não devolve o motivo: o líder só vê "indisponível".
 * `banco` existe para teste; em produção usa a conexão padrão.
 */
export async function indisponiveisNoPeriodo(
  ministerioId: number,
  inicio: DataEntrada,
  fim: DataEntrada | null | undefined,
  banco: AnyDb = db() as unknown as AnyDb,
): Promise<Indisponibilidade[]> {
  const di = diaSaoPaulo(inicio);
  const df = fim ? diaSaoPaulo(fim) : di;
  const vinculo = (tabela: typeof indisponibilidades | typeof folgasSemanais) =>
    and(eq(membrosMinisterio.usuarioId, tabela.usuarioId), eq(membrosMinisterio.igrejaId, tabela.igrejaId));
  const doMinisterio = and(
    eq(ministerios.id, membrosMinisterio.ministerioId),
    eq(ministerios.igrejaId, membrosMinisterio.igrejaId),
  );
  const aprovados = and(eq(membrosMinisterio.ministerioId, ministerioId), eq(membrosMinisterio.status, "aprovado"));

  const periodos = await banco
    .select({
      usuarioId: indisponibilidades.usuarioId,
      dataInicio: indisponibilidades.dataInicio,
      dataFim: indisponibilidades.dataFim,
    })
    .from(indisponibilidades)
    .innerJoin(membrosMinisterio, vinculo(indisponibilidades))
    .innerJoin(ministerios, doMinisterio)
    .where(and(aprovados, lte(indisponibilidades.dataInicio, df), gte(indisponibilidades.dataFim, di)));
  const semanais = await banco
    .select({ usuarioId: folgasSemanais.usuarioId, diaSemana: folgasSemanais.diaSemana })
    .from(folgasSemanais)
    .innerJoin(membrosMinisterio, vinculo(folgasSemanais))
    .innerJoin(ministerios, doMinisterio)
    .where(aprovados);
  return [...periodos, ...expandirFolgasSemanais(semanais, di, df)];
}

/** Datas "YYYY-MM-DD" de todos os dias da semana (0 = domingo) no mês (1-12). */
export function diasDaSemanaNoMes(ano: number, mes: number, diaSemana: number): string[] {
  const dias: string[] = [];
  const total = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  for (let d = 1; d <= total; d++) {
    if (new Date(Date.UTC(ano, mes - 1, d)).getUTCDay() === diaSemana) {
      dias.push(`${ano}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    }
  }
  return dias;
}
