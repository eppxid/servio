import Link from "next/link";
import { Cabecalho } from "@/components/Cabecalho";
import { db } from "@/db";
import type { AnyDb } from "@/lib/auth-core";
import { ministeriosDoLider } from "@/lib/escala/nucleo";
import { exigirUsuarioSemTroca, idSeguro } from "@/lib/ministerios/sessao";
import { listarBiblioteca } from "@/lib/repertorio/biblioteca";
import { NOME } from "@/lib/repertorio/links";
import { FormMusica } from "../../escalas/[eventoId]/[ministerioId]/repertorio/FormMusica";
import { FormConfirmar } from "../equipe/FormConfirmar";
import { editarAcao, excluirAcao, incluirAcao } from "./acoes";

export const dynamic = "force-dynamic";

/** Biblioteca de músicas do ministério (o layout do modo líder já barra o voluntário). */
export default async function Musicas({
  searchParams,
}: {
  searchParams: Promise<{ ministerio?: string; busca?: string; erro?: string; ok?: string }>;
}) {
  const ator = await exigirUsuarioSemTroca();
  const banco = db() as unknown as AnyDb;
  const meus = await ministeriosDoLider(banco, ator);
  const { ministerio, busca: pedida, erro, ok } = await searchParams;
  const escolhido = meus.find((x) => x.id === idSeguro(ministerio)) ?? meus[0];
  const busca = typeof pedida === "string" ? pedida.slice(0, 200) : "";
  const musicas = escolhido ? await listarBiblioteca(banco, ator, escolhido.id, busca) : [];

  return (
    <div className="tela">
      <Cabecalho eyebrow={escolhido ? escolhido.nome : "Modo líder"} titulo="Biblioteca de músicas">
        <Link href="/lider/cultos" className="tbtn">
          ← Cultos
        </Link>
      </Cabecalho>
      {meus.length > 1 && (
        <nav aria-label="Ministério" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {meus.map((x) => (
            <Link
              key={x.id}
              href={`/lider/musicas?ministerio=${x.id}`}
              className={`tbtn ${x.id === escolhido?.id ? "tbtn--p" : "tbtn--soft"}`}
              aria-current={x.id === escolhido?.id ? "page" : undefined}
            >
              {x.nome}
            </Link>
          ))}
        </nav>
      )}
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

      {!escolhido ? (
        <section className="list vazio">
          <p>Nenhum ministério ainda. Crie um ministério para montar a biblioteca.</p>
        </section>
      ) : (
        <>
          <form key={`busca-${escolhido.id}-${busca}`} role="search" action="/lider/musicas" className="flex gap-2">
            <input type="hidden" name="ministerio" value={escolhido.id} />
            <input
              type="search"
              name="busca"
              defaultValue={busca}
              placeholder="Título ou artista"
              aria-label="Buscar na biblioteca"
              maxLength={200}
              className="campo min-w-0 flex-1"
            />
            <button type="submit" className="tbtn tbtn--soft">
              Buscar
            </button>
          </form>

          {musicas.length === 0 ? (
            <section className="list vazio">
              <p>{busca ? "Nenhuma música encontrada." : "A biblioteca deste ministério está vazia."}</p>
              {busca && (
                <div className="vazio__acoes">
                  <Link href={`/lider/musicas?ministerio=${escolhido.id}`} className="tbtn tbtn--soft">
                    Ver todas
                  </Link>
                </div>
              )}
            </section>
          ) : (
            <ul aria-label="Músicas da biblioteca" className="grid items-start gap-4 md:grid-cols-2">
              {musicas.map((m) => {
                const v = {
                  titulo: m.titulo,
                  artista: m.artista,
                  tom: m.tom,
                  bpm: m.bpm,
                  observacao: m.observacao,
                  links: m.links,
                };
                const ocultos = (
                  <>
                    <input type="hidden" name="ministerio" value={escolhido.id} />
                    <input type="hidden" name="musica" value={m.id} />
                  </>
                );
                return (
                  <li key={m.id} className="card space-y-2">
                    <div>
                      <p className="font-semibold">
                        {m.titulo}
                        {m.tom && <span className="chip chip--plain ml-2">Tom {m.tom}</span>}
                        {m.bpm !== null && <span className="chip chip--plain ml-2">BPM {m.bpm}</span>}
                      </p>
                      {m.artista && <p className="text-sm text-muted">{m.artista}</p>}
                      {m.observacao && <p className="text-xs text-muted">{m.observacao}</p>}
                    </div>
                    {m.links.length > 0 && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        {m.links.map((l) => (
                          <a key={l.provedor} href={l.url} target="_blank" rel="noopener noreferrer" className="link">
                            {NOME[l.provedor]}
                          </a>
                        ))}
                      </div>
                    )}
                    <div className="space-y-2 border-t border-line pt-2">
                      <details>
                        <summary className="btn btn--sm cursor-pointer">Editar</summary>
                        <form action={editarAcao} className="mt-2 space-y-2">
                          {ocultos}
                          <FormMusica key={JSON.stringify(v)} v={v} comBpm />
                          <button type="submit" className="btn btn--primary btn--block">
                            Salvar
                          </button>
                        </form>
                      </details>
                      <FormConfirmar
                        action={excluirAcao}
                        pergunta={`Excluir "${m.titulo}" da biblioteca? Os cultos já montados não mudam.`}
                      >
                        {ocultos}
                        <button type="submit" className="btn btn--danger btn--block">
                          Excluir
                        </button>
                      </FormConfirmar>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <section className="card space-y-3">
            <h2 className="card__title">Incluir na biblioteca</h2>
            <form key={escolhido.id} action={incluirAcao} className="space-y-2">
              <input type="hidden" name="ministerio" value={escolhido.id} />
              <FormMusica comBpm />
              <button type="submit" className="btn btn--primary btn--block">
                Incluir
              </button>
            </form>
          </section>
        </>
      )}
    </div>
  );
}
