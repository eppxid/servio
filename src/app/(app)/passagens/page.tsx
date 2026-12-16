import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { Cabecalho } from "@/components/Cabecalho";
import { db } from "@/db";
import type { AnyDb } from "@/lib/auth-core";
import { exigirUsuarioSemTroca } from "@/lib/ministerios/sessao";
import { listarCultosProximos, textoContagem } from "@/lib/passagens/nucleo";
import { FUSO } from "@/lib/recorrencia";

export const dynamic = "force-dynamic";

export default async function PassagensDosCultos() {
  const ator = await exigirUsuarioSemTroca();
  const cultos = await listarCultosProximos(db() as unknown as AnyDb, ator, new Date());
  return (
    <div className="space-y-5">
      <Cabecalho eyebrow="Próximos 14 dias" titulo="Passagens dos cultos">
        <Link href="/inicio" className="btn">
          ← Voltar
        </Link>
      </Cabecalho>
      {cultos.length === 0 ? (
        <p className="text-sm text-muted">Nenhum culto nos próximos 14 dias.</p>
      ) : (
        <ul className="list">
          {cultos.map((c) => (
            <li key={c.id}>
              <Link href={`/culto/${c.id}/passagens`} className="row">
                <span className="row__tx">
                  <b>{c.titulo}</b>
                  <span>{formatInTimeZone(c.inicio, FUSO, "dd/MM HH:mm")}</span>
                </span>
                <span className="row__end text-sm text-muted">{textoContagem(c.passagens)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
