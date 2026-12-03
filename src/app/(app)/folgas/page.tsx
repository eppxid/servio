import { and, asc, eq, gte } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import { Cabecalho } from "@/components/Cabecalho";
import { db } from "@/db";
import { indisponibilidades } from "@/db/schema";
import { exigirUsuario } from "@/lib/auth";
import { diasDeFolgaSemanal, folgasSemanaisDoUsuario, NOMES_DIA_SEMANA, todaSemana } from "@/lib/disponibilidade";
import { FUSO } from "@/lib/recorrencia";
import { excluirIndisponibilidade } from "../perfil/acoes";
import { salvarFolgasSemanais } from "./acoes";
import { CalendarioFolgas } from "./CalendarioFolgas";

export const dynamic = "force-dynamic";

function diasDoPeriodo(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  const d = new Date(`${inicio}T12:00:00Z`);
  const f = new Date(`${fim}T12:00:00Z`);
  for (let n = 0; d <= f && n < 366; n++, d.setUTCDate(d.getUTCDate() + 1)) dias.push(d.toISOString().slice(0, 10));
  return dias;
}

const br = (iso: string) => iso.split("-").reverse().join("/");
const maiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

export default async function Folgas({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erro?: string }>;
}) {
  const usuario = await exigirUsuario();
  const { ok, erro } = await searchParams;
  const hoje = formatInTimeZone(new Date(), FUSO, "yyyy-MM-dd");
  const periodos = await db()
    .select({ id: indisponibilidades.id, inicio: indisponibilidades.dataInicio, fim: indisponibilidades.dataFim })
    .from(indisponibilidades)
    .where(
      and(
        eq(indisponibilidades.usuarioId, usuario.id),
        eq(indisponibilidades.igrejaId, usuario.igrejaId),
        gte(indisponibilidades.dataFim, hoje),
      ),
    )
    .orderBy(asc(indisponibilidades.dataInicio));
  const semanais = await folgasSemanaisDoUsuario(usuario);
  const diasSemana = semanais.map((s) => s.diaSemana);
  const avulsas = periodos.flatMap((p) => diasDoPeriodo(p.inicio, p.fim));
  const folgas = [...new Set([...avulsas, ...diasDeFolgaSemanal(semanais, hoje)])];

  return (
    <div className="tela">
      <Cabecalho eyebrow="Indisponibilidade" titulo="Folgas" />
      {erro && (
        <p role="alert" className="alerta alerta--bad">
          {erro}
        </p>
      )}
      {ok && (
        <p role="status" className="alerta alerta--good">
          {ok}
        </p>
      )}
      <CalendarioFolgas
        folgas={folgas}
        avulsas={avulsas}
        diasSemana={diasSemana}
        rotulosSemana={NOMES_DIA_SEMANA.map((_, i) => todaSemana(i))}
      />
      <section data-enter>
        <h2 className="card__title" style={{ margin: "4px 4px 8px" }}>
          Próximas folgas
        </h2>
        {periodos.length === 0 && diasSemana.length === 0 ? (
          <p className="muted" style={{ padding: "0 4px" }}>
            Nenhuma folga marcada.
          </p>
        ) : (
          <div className="list">
            {diasSemana.map((d) => (
              <div key={`semana-${d}`} className="row">
                <span className="row__tx">
                  <b>{maiuscula(todaSemana(d))}</b>
                </span>
              </div>
            ))}
            {periodos.map((p) => (
              <div key={p.id} className="row">
                <span className="row__tx">
                  <b>{p.inicio === p.fim ? br(p.inicio) : `${br(p.inicio)} a ${br(p.fim)}`}</b>
                </span>
                <form action={excluirIndisponibilidade} className="row__end">
                  <input type="hidden" name="id" value={p.id} />
                  <button type="submit" className="tbtn" aria-label={`Excluir folga ${br(p.inicio)}`}>
                    Excluir
                  </button>
                </form>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="card" data-tour="folgas-semanais">
        <h2 className="card__title">Folga toda semana</h2>
        {/* A chave remonta as caixas quando o que está salvo muda. */}
        <form key={diasSemana.join()} action={salvarFolgasSemanais} style={{ display: "grid", gap: 12, marginTop: 12 }}>
          <div className="grid grid-cols-2 gap-x-3">
            {NOMES_DIA_SEMANA.map((nome, i) => (
              <label key={nome} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="dias"
                  value={i}
                  defaultChecked={diasSemana.includes(i)}
                  className="caixa size-5"
                />
                {nome}
              </label>
            ))}
          </div>
          <button type="submit" className="tbtn tbtn--p">
            Salvar
          </button>
        </form>
      </section>
    </div>
  );
}
