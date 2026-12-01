import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

export const mesValido = (mes: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);

/** "2026-12" → "dezembro de 2026". */
export function mesPorExtenso(mes: string): string {
  const [ano, m] = mes.split("-").map(Number);
  return format(new Date(ano, m - 1, 1), "MMMM 'de' yyyy", { locale: ptBR });
}
