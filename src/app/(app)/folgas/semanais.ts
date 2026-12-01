// Fora de acoes.ts de propósito: num arquivo "use server" o export viraria ação pública, com o ator vindo do cliente.
import { and, eq, notInArray } from "drizzle-orm";
import { folgasSemanais } from "@/db/schema";
import type { AnyDb } from "@/lib/auth-core";

/**
 * Deixa gravados exatamente os dias da semana recebidos do formulário ("0" a "6").
 * Qualquer outro valor é ignorado; lista vazia apaga todas as folgas semanais do usuário.
 */
export async function gravarFolgasSemanais(
  banco: AnyDb,
  usuario: { id: number; igrejaId: number },
  valores: readonly unknown[],
) {
  const dias = [...new Set(valores.map(String).filter((v) => /^[0-6]$/.test(v)).map(Number))];
  await banco.transaction(async (txBruto) => {
    const tx = txBruto as unknown as AnyDb;
    await tx
      .delete(folgasSemanais)
      .where(
        and(
          eq(folgasSemanais.usuarioId, usuario.id),
          eq(folgasSemanais.igrejaId, usuario.igrejaId),
          dias.length ? notInArray(folgasSemanais.diaSemana, dias) : undefined,
        ),
      );
    if (dias.length === 0) return;
    await tx
      .insert(folgasSemanais)
      .values(dias.map((diaSemana) => ({ igrejaId: usuario.igrejaId, usuarioId: usuario.id, diaSemana })))
      .onConflictDoNothing();
  });
}
