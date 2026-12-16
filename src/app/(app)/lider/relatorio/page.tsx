import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { Cabecalho } from "@/components/Cabecalho";
import { hojeIso, nomeDoMes, somarMes } from "@/components/app/calendario-grade";
import { db } from "@/db";
import type { AnyDb } from "@/lib/auth-core";
import { ministeriosDaEscala, querTodos } from "@/lib/escala/nucleo";
import { linkWhatsApp, textoEscalaDoMes } from "@/lib/escala/texto";
import { exigirUsuarioSemTroca, idSeguro } from "@/lib/ministerios/sessao";
import { FUSO } from "@/lib/recorrencia";
import { escalaDoMes } from "@/lib/relatorio/escala-do-mes";
import { relatorioDoMes } from "@/lib/relatorio/funcoes";
import { Compartilhar } from "./Compartilhar";
import { mesPorExtenso, mesValido } from "./mes";
import estilos from "./relatorio.module.css";

export const dynamic = "force-dynamic";

export default async function Relatorio({ searchParams }: { searchParams: Promise<{ mes?: string; ministerio?: string; todos?: string | string[] }> }) {
  const ator = await exigirUsuarioSemTroca();
  const { mes: pedido, ministerio: m, todos: pedidoTodos } = await searchParams;
  const todos = querTodos(pedidoTodos, ator);
  const mes = pedido && mesValido(pedido) ? pedido : hojeIso().slice(0, 7);
  const banco = db() as unknown as AnyDb;
  const { ministerios } = await ministeriosDaEscala(banco, ator, todos);
  const ministerio = ministerios.find((x) => x.id === idSeguro(m)) ?? ministerios[0];

  if (ministerio === undefined) {
    return (
      <div className="tela">
        <Cabecalho eyebrow="Modo líder" titulo="Relatório" />
        <section className="list vazio">
          <p>Você não lidera nenhum ministério.</p>
        </section>
      </div>
    );
  }
  const ministerioId = ministerio.id;
  const r = await relatorioDoMes(banco, ator, ministerioId, mes);
  const escala = await escalaDoMes(banco, ator, ministerioId, mes);
  const texto = textoEscalaDoMes(ministerio.nome, mesPorExtenso(mes), escala.cultos);
  const link = (mesAlvo: string, ministerioAlvo: number) =>
    `/lider/relatorio?mes=${mesAlvo}&ministerio=${ministerioAlvo}${todos ? "&todos=1" : ""}`;

  return (
    <div className="tela">
      <Cabecalho eyebrow="Modo líder" titulo="Relatório" />
      <Compartilhar
        key={`${ministerioId}-${mes}`}
        texto={texto}
        hrefWhatsApp={linkWhatsApp(texto)}
        mes={mes}
        ministerioId={ministerioId}
        ministerioNome={ministerio.nome}
        temCultos={escala.cultos.length > 0}
      />
      {ministerios.length > 1 && (
        <nav aria-label="Ministério" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {ministerios.map((x) => (
            <Link
              key={x.id}
              href={link(mes, x.id)}
              className={x.id === ministerioId ? "tbtn tbtn--p" : "tbtn tbtn--soft"}
              aria-current={x.id === ministerioId ? "page" : undefined}
            >
              {x.nome}
            </Link>
          ))}
        </nav>
      )}
      <nav aria-label="Mês" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Link href={link(somarMes(mes, -1), ministerioId)} className="tbtn" aria-label="Mês anterior">
          ←
        </Link>
        <b aria-live="polite">{nomeDoMes(mes)}</b>
        <Link href={link(somarMes(mes, 1), ministerioId)} className="tbtn" aria-label="Próximo mês">
          →
        </Link>
      </nav>
      {r.cultos.length === 0 ? (
        <section className="list vazio">
          <p>Nenhuma escala neste mês.</p>
        </section>
      ) : (
        <>
          <h2 className="sec">Cultos do mês</h2>
          {r.cultos.map((c) => (
            <article key={c.eventoId} className="card">
              <div className="card__head">
                <h3 className="card__title">
                  {formatInTimeZone(c.inicio, FUSO, "dd/MM")} · {c.titulo}
                </h3>
                {!c.publicada && <span className="chip chip--warn">rascunho</span>}
              </div>
              {c.funcoes.map((f) => (
                <p key={f.funcao}>
                  <span className="muted">{f.funcao}:</span> {f.pessoas.join(", ")}
                </p>
              ))}
            </article>
          ))}
          <h2 className="sec">Quem serviu</h2>
          {/* Foco por teclado para rolar a tabela quando há muitas funções. */}
          <div className={`list ${estilos.rolagem}`} role="region" aria-label="Quem serviu" tabIndex={0}>
            <table className={estilos.tabela}>
              <thead>
                <tr>
                  <th scope="col">Pessoa</th>
                  {r.funcoes.map((f) => (
                    <th key={f} scope="col">
                      {f}
                    </th>
                  ))}
                  <th scope="col">Total</th>
                </tr>
              </thead>
              <tbody>
                {r.contagem.map((p) => (
                  <tr key={p.usuarioId}>
                    <th scope="row">{p.nome}</th>
                    {r.funcoes.map((f) => (
                      <td key={f}>{Object.hasOwn(p.porFuncao, f) ? p.porFuncao[f] : "–"}</td>
                    ))}
                    <td>
                      <b>{p.total}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
