import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import { Cabecalho } from "@/components/Cabecalho";
import { db } from "@/db";
import { eventos } from "@/db/schema";
import type { AnyDb } from "@/lib/auth-core";
import { ErroAcesso } from "@/lib/ministerios/nucleo";
import { exigirUsuarioSemTroca, idSeguro } from "@/lib/ministerios/sessao";
import { formatarReferencia, VERSOES } from "@/lib/passagens/biblia";
import { CATEGORIAS, listarPassagens, MAX_OBSERVACAO, textoPassagens } from "@/lib/passagens/nucleo";
import { FUSO } from "@/lib/recorrencia";
import { linkWhatsAppTexto } from "@/lib/repertorio/nucleo";
import { excluirAcao, incluirAcao, moverAcao } from "./acoes";
import { Copiar } from "./Copiar";

export const dynamic = "force-dynamic";

export default async function Passagens({
  params,
  searchParams,
}: {
  params: Promise<{ eventoId: string }>;
  searchParams: Promise<{ erro?: string; ok?: string }>;
}) {
  const ator = await exigirUsuarioSemTroca();
  const eventoId = idSeguro((await params).eventoId);
  if (!eventoId) notFound();
  const banco = db() as unknown as AnyDb;
  let r;
  try {
    r = await listarPassagens(banco, ator, eventoId);
  } catch (erro) {
    if (erro instanceof ErroAcesso) notFound();
    throw erro;
  }
  const [evento] = await banco
    .select({ titulo: eventos.titulo, inicio: eventos.inicio })
    .from(eventos)
    .where(and(eq(eventos.id, eventoId), eq(eventos.igrejaId, ator.igrejaId)))
    .limit(1);
  if (!evento) notFound();
  const { erro, ok } = await searchParams;
  const ocultos = (id: number) => (
    <>
      <input type="hidden" name="evento" value={eventoId} />
      <input type="hidden" name="item" value={id} />
    </>
  );

  return (
    <div className="space-y-5">
      <Cabecalho
        eyebrow={`${evento.titulo} · ${formatInTimeZone(evento.inicio, FUSO, "dd/MM HH:mm")}`}
        titulo="Passagens"
      >
        <Link href={r.lider ? `/lider/cultos/${eventoId}` : "/inicio"} className="btn">
          ← Voltar
        </Link>
      </Cabecalho>
      {erro && (
        <p role="alert" className="alerta alerta--bad">
          {erro}
        </p>
      )}
      {ok && <p className="alerta alerta--good">{ok}</p>}

      {r.grupos.length === 0 && <p className="text-sm text-muted">Nenhuma passagem neste culto.</p>}
      {r.grupos.map((g) => (
        <section key={g.categoria} aria-label={g.nome} className="space-y-2">
          <h2 className="sec">{g.nome}</h2>
          <ol className="grid items-start gap-4 md:grid-cols-2">
            {g.passagens.map((p, n) => {
              const referencia = formatarReferencia(p);
              return (
                <li key={p.id} className="card space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-lg font-semibold">{referencia}</p>
                      {p.observacao && <p className="text-sm text-muted">{p.observacao}</p>}
                    </div>
                    <Copiar texto={referencia} />
                  </div>
                  {(r.lider || p.criadoPor === ator.id) && (
                    <div className="grid grid-cols-3 gap-2 border-t border-line pt-2">
                      <form action={moverAcao}>
                        {ocultos(p.id)}
                        <input type="hidden" name="direcao" value="subir" />
                        <button className="btn btn--block" disabled={n === 0} aria-label={`Subir ${referencia}`}>
                          ↑
                        </button>
                      </form>
                      <form action={moverAcao}>
                        {ocultos(p.id)}
                        <input type="hidden" name="direcao" value="descer" />
                        <button
                          className="btn btn--block"
                          disabled={n === g.passagens.length - 1}
                          aria-label={`Descer ${referencia}`}
                        >
                          ↓
                        </button>
                      </form>
                      <form action={excluirAcao}>
                        {ocultos(p.id)}
                        <button className="btn btn--danger btn--block" aria-label={`Excluir ${referencia}`}>
                          Excluir
                        </button>
                      </form>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      <section className="card space-y-3">
        <h2 className="card__title">Incluir passagem</h2>
        <form action={incluirAcao} className="space-y-2">
          <input type="hidden" name="evento" value={eventoId} />
          <label className="rotulo">
            <span className="text-ink font-semibold">Categoria</span>
            <select name="categoria" className="campo">
              {CATEGORIAS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="rotulo col-span-2">
              <span className="text-ink font-semibold">Referência</span>
              <input name="referencia" placeholder="Lucas 21:1-3" required maxLength={100} autoComplete="off" className="campo" />
            </label>
            <label className="rotulo">
              <span className="text-ink font-semibold">Versão</span>
              <select name="versao" defaultValue="" className="campo">
                <option value="">—</option>
                {VERSOES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="rotulo">
            <span className="text-ink font-semibold">Observação</span>
            <input name="observacao" maxLength={MAX_OBSERVACAO} autoComplete="off" className="campo" />
          </label>
          <button className="btn btn--primary btn--block">Incluir</button>
        </form>
      </section>

      {r.grupos.length > 0 && (
        <a
          href={linkWhatsAppTexto(textoPassagens(evento.titulo, r.grupos))}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn--block"
        >
          Compartilhar no WhatsApp
        </a>
      )}
    </div>
  );
}
