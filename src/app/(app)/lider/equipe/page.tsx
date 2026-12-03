import Link from "next/link";
import { headers } from "next/headers";
import { Avatar } from "@/components/Avatar";
import { Cabecalho } from "@/components/Cabecalho";
import { IconeApp } from "@/components/app/icones";
import { db } from "@/db";
import { lerConvitePessoal, listarAparelhos, listarPedidosPendentes, type PapelConvite } from "@/lib/acesso/nucleo";
import { SENHA_MINIMA, type AnyDb } from "@/lib/auth-core";
import { versoesDeFoto } from "@/lib/foto/nucleo";
import { ministeriosDoLider } from "@/lib/escala/nucleo";
import { pessoasParaIncluir } from "@/lib/ministerios/nucleo";
import { exigirUsuarioSemTroca, idSeguro } from "@/lib/ministerios/sessao";
import {
  adicionarFuncao,
  aprovarEntrada,
  aprovarFuncaoDesejada,
  aprovarPedidoInteiro,
  decidirPedidoAcessoAcao,
  excluirFuncaoAcao,
  gerarConvitePessoalAcao,
  recusarEntrada,
  recusarFuncaoDesejada,
  renomearFuncaoAcao,
} from "./actions";
import { ApagarLinkNovo } from "./ApagarLinkNovo";
import { CompartilharConvite } from "./CompartilharConvite";
import { carregarEquipe } from "./dados";
import estilo from "./equipe.module.css";
import { IncluirPessoa } from "./IncluirPessoa";
import { lerLinkNovo } from "./link-novo";
import { ListaMembros } from "./ListaMembros";
import { MinisteriosAdmin } from "./MinisteriosAdmin";
import { SeloPapel } from "./SeloPapel";

export const dynamic = "force-dynamic";

type Aba = "pedidos" | "membros" | "funcoes" | "ministerios";

/** Equipe do líder: pedidos, membros e funções do ministério; o admin também gere os ministérios. */
export default async function Equipe({
  searchParams,
}: {
  searchParams: Promise<{
    ministerio?: string;
    aba?: string;
    nome?: string;
    sobrenome?: string;
    pedido?: string;
    ok?: string;
    erro?: string;
  }>;
}) {
  const usuario = await exigirUsuarioSemTroca();
  const admin = usuario.papelGlobal === "admin";
  const meus = await ministeriosDoLider(db() as unknown as AnyDb, usuario);
  const { ministerio, aba: abaPedida, nome: nomePedido, sobrenome: sobrenomePedido, pedido, ok, erro } = await searchParams;
  const escolhido = meus.find((x) => x.id === idSeguro(ministerio)) ?? meus[0];
  const equipe = escolhido ? await carregarEquipe(usuario, escolhido.id) : null;

  const abasValidas: Aba[] = equipe ? ["pedidos", "membros", "funcoes"] : [];
  if (admin) abasValidas.push("ministerios");
  const padrao: Aba = equipe && equipe.pedidos.length > 0 ? "pedidos" : equipe ? "membros" : "ministerios";
  const aba = abasValidas.find((a) => a === abaPedida) ?? padrao;
  const rotulo: Record<Aba, string> = { pedidos: "Pedidos", membros: "Membros", funcoes: "Funções", ministerios: "Ministérios" };
  const href = (a: Aba) => `/lider/equipe?${escolhido ? `ministerio=${escolhido.id}&` : ""}aba=${a}`;

  const banco = db() as unknown as AnyDb;
  let link: string | null = null;
  let nomeDoConvite = "";
  let papelDoConvite: PapelConvite = "voluntario";
  const acesso = await lerLinkNovo();
  if (acesso) {
    const dono = await lerConvitePessoal(banco, acesso);
    if (dono && dono.ministerioId === escolhido?.id) {
      const h = await headers();
      const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
      const proto = h.get("x-forwarded-proto") ?? "https";
      link = `${proto}://${host}/acesso/${acesso}`;
      nomeDoConvite = dono.nome;
      papelDoConvite = dono.papel;
    }
  }
  const pedidosAcesso = equipe && escolhido && aba === "membros" ? await listarPedidosPendentes(banco, usuario, admin ? undefined : escolhido.id) : [];
  const pessoasParaIncluirLista = admin && equipe && escolhido && aba === "membros" ? await pessoasParaIncluir(banco, usuario, escolhido.id) : [];
  const fotosDono = await versoesDeFoto(banco, pedidosAcesso.flatMap((p) => (p.donoId ? [p.donoId] : [])));
  const aparelhosDe = new Map<number, Awaited<ReturnType<typeof listarAparelhos>>>();
  if (equipe && aba === "membros") {
    for (const m of equipe.membros) aparelhosDe.set(m.usuarioId, await listarAparelhos(banco, m.usuarioId));
  }
  const pedidoId = /^[0-9]+$/.test(pedido ?? "") ? (pedido ?? "") : "";

  return (
    <div className="tela">
      {acesso && <ApagarLinkNovo />}
      <Cabecalho
        eyebrow={equipe && escolhido ? `${escolhido.nome} · ${equipe.membros.length} ${equipe.membros.length === 1 ? "pessoa" : "pessoas"}` : "Modo líder"}
        titulo="Equipe"
      />
      {meus.length > 1 && (
        <nav aria-label="Ministério" data-tour="equipe-ministerio" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {meus.map((x) => (
            <Link
              key={x.id}
              href={`/lider/equipe?ministerio=${x.id}${abaPedida && abaPedida !== "ministerios" ? `&aba=${abaPedida}` : ""}`}
              className={`tbtn ${x.id === escolhido?.id ? "tbtn--p" : "tbtn--soft"}`}
              aria-current={x.id === escolhido?.id ? "page" : undefined}
            >
              {x.nome}
            </Link>
          ))}
        </nav>
      )}

      <nav aria-label="Seções da equipe" data-tour="equipe-abas" className={estilo.abas}>
        {abasValidas.map((a) => (
          <Link key={a} href={href(a)} className={`${estilo.aba} ${a === aba ? estilo.ativa : ""}`} aria-current={a === aba ? "page" : undefined}>
            {rotulo[a]}
            {a === "pedidos" && equipe && equipe.pedidos.length > 0 && <span className={estilo.contador}>{equipe.pedidos.length}</span>}
          </Link>
        ))}
      </nav>

      {erro && (
        <p role="alert" className={`${estilo.aviso} ${estilo.erro}`}>
          {erro === "senha"
            ? `A senha precisa de ${SENHA_MINIMA} caracteres ou mais.`
            : erro === "nome"
              ? "Digite o nome e o sobrenome, com 2 a 60 letras cada."
              : erro === "ultimo_admin"
                ? "A igreja precisa de ao menos um administrador. Promova outra pessoa antes."
                : erro === "incluir"
                  ? "Não foi possível incluir essa pessoa. Atualize a página e tente de novo."
                  : erro === "so_admin"
                    ? "Só o administrador gera o link de acesso ou a senha temporária dessa pessoa."
                    : "Confira os campos."}
        </p>
      )}
      {ok === "senha" && (
        <p role="status" className={estilo.aviso}>
          Senha temporária definida. A pessoa troca no próximo acesso.
        </p>
      )}

      {ok === "incluido" && (
        <p role="status" className={estilo.aviso}>
          Pessoa incluída no ministério.
        </p>
      )}

      {equipe && escolhido && aba === "pedidos" && (
        <>
          {equipe.recomendacoes.length > 0 && (
            <section aria-label="Recomendações" style={{ display: "grid", gap: 8 }}>
              {equipe.recomendacoes.map((r) => (
                <p key={r.funcaoId} className={estilo.reco}>
                  <IconeApp nome="magia" />
                  <span>
                    {r.desejam} {r.desejam === 1 ? "pessoa quer" : "pessoas querem"} servir em {r.funcao}
                  </span>
                </p>
              ))}
            </section>
          )}
          <section aria-label="Pedidos pendentes" data-tour="equipe-pedidos" style={{ display: "grid", gap: 12 }}>
            {equipe.pedidos.map((p) => (
              <div key={p.membroId} className={estilo.pedido}>
                <div className={estilo.quem}>
                  <Avatar nome={p.nome} usuarioId={p.usuarioId} fotoVersao={p.fotoVersao} />
                  <div>
                    <b>{p.nome}</b>
                    <span>{p.status === "pendente" ? "Quer entrar no ministério" : "Pediu novas funções"}</span>
                  </div>
                </div>
                {p.funcoesDesejadas.map((f) => (
                  <div key={f.funcaoId} className={estilo.funcao}>
                    <span>Quer servir em {f.nome}</span>
                    <form action={recusarFuncaoDesejada}>
                      <input type="hidden" name="membro" value={p.membroId} />
                      <input type="hidden" name="funcao" value={f.funcaoId} />
                      <button type="submit" className="tbtn" aria-label={`Recusar ${f.nome} para ${p.nome}`}>
                        Recusar
                      </button>
                    </form>
                    <form action={aprovarFuncaoDesejada}>
                      <input type="hidden" name="membro" value={p.membroId} />
                      <input type="hidden" name="funcao" value={f.funcaoId} />
                      <button type="submit" className="tbtn tbtn--p" aria-label={`Aprovar ${f.nome} para ${p.nome}`}>
                        Aprovar
                      </button>
                    </form>
                  </div>
                ))}
                {(p.status === "pendente" || p.funcoesDesejadas.length > 1) && (
                  <div className={estilo.acoes}>
                    {p.status === "pendente" && (
                      <>
                        <form action={recusarEntrada}>
                          <input type="hidden" name="membro" value={p.membroId} />
                          <button type="submit" className="tbtn" aria-label={`Recusar entrada de ${p.nome}`}>
                            Recusar
                          </button>
                        </form>
                        <form action={aprovarEntrada}>
                          <input type="hidden" name="membro" value={p.membroId} />
                          <button type="submit" className="tbtn" aria-label={`Aprovar entrada de ${p.nome}`}>
                            Só a entrada
                          </button>
                        </form>
                      </>
                    )}
                    {p.funcoesDesejadas.length > 0 && (
                      <form action={aprovarPedidoInteiro}>
                        <input type="hidden" name="membro" value={p.membroId} />
                        {p.funcoesDesejadas.map((f) => (
                          <input key={f.funcaoId} type="hidden" name="funcao" value={f.funcaoId} />
                        ))}
                        <button type="submit" className="tbtn tbtn--p" aria-label={`Aprovar tudo de ${p.nome}`}>
                          {p.funcoesDesejadas.length > 1 ? `Aprovar as ${p.funcoesDesejadas.length}` : "Aprovar tudo"}
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            ))}
            {equipe.pedidos.length === 0 && (
              <div className="list">
                <p className="row" style={{ color: "var(--muted)" }}>
                  Nenhum pedido pendente.
                </p>
              </div>
            )}
          </section>
        </>
      )}

      {equipe && escolhido && aba === "membros" && (
        <>
          {pedidosAcesso.length > 0 && (
            <section aria-label="Pedidos de acesso" style={{ display: "grid", gap: 8 }}>
              <h2 className="eyebrow">Pedidos de acesso ({pedidosAcesso.length})</h2>
              {pedidosAcesso.map((p) => {
                const mesma = p.tipo === "mesma_pessoa";
                const dono = `${p.conviteNome} ${p.conviteSobrenome}`.trim();
                const pedinte = `${p.nome ?? ""} ${p.sobrenome ?? ""}`.trim();
                const dados = new URLSearchParams({ ministerio: String(p.ministerioId), aba: "membros", nome: p.nome ?? "", sobrenome: p.sobrenome ?? "", pedido: String(p.id) });
                const donoAdmin = mesma && p.donoPapelGlobal === "admin";
                const podeRecusar = !donoAdmin || admin;
                const podeAprovar = !donoAdmin || (admin && p.donoId !== usuario.id);
                return (
                  <div key={p.id} className={estilo.pedido}>
                    <div className={estilo.quem}>
                      <Avatar nome={mesma ? dono : pedinte} usuarioId={mesma ? p.donoId : null} fotoVersao={mesma && p.donoId ? fotosDono.get(p.donoId) : undefined} />
                      <div>
                        <b>
                          {mesma ? `Aparelho novo para ${dono}` : pedinte}
                          {mesma && <SeloPapel papel={donoAdmin ? "admin" : (p.donoPapelMembro ?? "voluntario")} />}
                        </b>
                        <span>
                          {mesma ? p.rotulo : `Pediu um convite (abriu o link de ${dono})`}
                          {admin && p.ministerioId !== escolhido.id ? ` · ${p.ministerio}` : ""}
                        </span>
                      </div>
                    </div>
                    <div className={estilo.acoes}>
                      {!podeAprovar && <span className={estilo.fim}>Só outro administrador aprova este aparelho.</span>}
                      {podeRecusar && (
                        <form action={decidirPedidoAcessoAcao}>
                          <input type="hidden" name="pedido" value={p.id} />
                          <input type="hidden" name="aprovar" value="0" />
                          <button type="submit" className="tbtn" aria-label={`Recusar pedido de ${mesma ? dono : pedinte}`}>
                            Recusar
                          </button>
                        </form>
                      )}
                      {mesma ? (
                        podeAprovar && (
                          <form action={decidirPedidoAcessoAcao}>
                            <input type="hidden" name="pedido" value={p.id} />
                            <input type="hidden" name="aprovar" value="1" />
                            <button type="submit" className="tbtn tbtn--p" aria-label={`Aprovar aparelho de ${dono}`}>
                              Aprovar
                            </button>
                          </form>
                        )
                      ) : (
                        <Link href={`/lider/equipe?${dados}`} className="tbtn tbtn--p">
                          Gerar convite
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          )}
          {admin && (
            <section aria-label="Incluir pessoa já cadastrada" data-tour="equipe-incluir" className={estilo.convite}>
              <b>Incluir pessoa já cadastrada</b>
              {pessoasParaIncluirLista.length > 0 ? (
                <IncluirPessoa ministerioId={escolhido.id} pessoas={pessoasParaIncluirLista} />
              ) : (
                <p>Todas as pessoas cadastradas já estão neste ministério.</p>
              )}
            </section>
          )}
          <section aria-label="Convidar pessoa" data-tour="equipe-convite" className={estilo.convite}>
            <b>Convidar pessoa</b>
            <p>O link vale por 14 dias. Compartilhe pelo WhatsApp.</p>
            <form action={gerarConvitePessoalAcao} className={estilo.bloco}>
              <input type="hidden" name="ministerio" value={escolhido.id} />
              <input type="hidden" name="pedido" value={pedidoId} />
              <input name="nome" required minLength={2} maxLength={60} className="campo" aria-label="Nome" placeholder="Nome" defaultValue={nomePedido ?? ""} autoComplete="off" />
              <input name="sobrenome" required minLength={2} maxLength={60} className="campo" aria-label="Sobrenome" placeholder="Sobrenome" defaultValue={sobrenomePedido ?? ""} autoComplete="off" />
              {admin && (
                <select name="papel" defaultValue="voluntario" className="campo" aria-label="Papel">
                  <option value="voluntario">Voluntário</option>
                  <option value="lider">Líder do ministério</option>
                  <option value="admin">Administrador</option>
                </select>
              )}
              <button type="submit" className="tbtn tbtn--p">
                Gerar convite
              </button>
            </form>
            {link && (
              <>
                <p>
                  Convite para {nomeDoConvite}
                  <SeloPapel papel={papelDoConvite} />
                </p>
                <CompartilharConvite link={link} nome={nomeDoConvite} />
              </>
            )}
          </section>
          <section aria-label="Membros" style={{ display: "grid", gap: 8 }}>
            <h2 className="eyebrow">Membros ({equipe.membros.length})</h2>
            <ListaMembros
              ministerioId={escolhido.id}
              membros={equipe.membros.map((x) => ({
                id: x.id,
                usuarioId: x.usuarioId,
                fotoVersao: x.fotoVersao,
                nome: x.nome,
                papel: x.papel,
                papelGlobal: x.papelGlobal,
                funcaoIds: x.funcaoIds,
                escalasNoMes: x.escalasNoMes,
                temEmail: !!x.email,
                aparelhos: (aparelhosDe.get(x.usuarioId) ?? []).map((ap) => ({
                  id: ap.id,
                  rotulo: ap.rotulo,
                  ultimoUso: (ap.ultimoUsoEm ?? ap.criadoEm).toISOString(),
                })),
              }))}
              funcoes={equipe.funcoes.map((f) => ({ id: f.id, nome: f.nome }))}
              admin={admin}
              senhaMinima={SENHA_MINIMA}
            />
          </section>
        </>
      )}

      {equipe && escolhido && aba === "funcoes" && (
        <section aria-label="Funções do ministério" data-tour="equipe-funcoes" style={{ display: "grid", gap: 8 }}>
          <div className="list">
            {equipe.funcoes.map((f) => (
              <div key={f.id} className="row">
                <form action={renomearFuncaoAcao} className={estilo.inline} style={{ flex: 1 }}>
                  <input type="hidden" name="funcao" value={f.id} />
                  <input name="nome" defaultValue={f.nome} required minLength={2} maxLength={80} autoComplete="off" className="campo" aria-label={`Nome da função ${f.nome}`} />
                  <button type="submit" className="tbtn tbtn--soft" aria-label={`Salvar ${f.nome}`}>
                    Salvar
                  </button>
                </form>
                <form action={excluirFuncaoAcao}>
                  <input type="hidden" name="funcao" value={f.id} />
                  <button type="submit" className={`tbtn ${estilo.perigo}`} aria-label={`Excluir ${f.nome}`}>
                    Excluir
                  </button>
                </form>
              </div>
            ))}
            <form action={adicionarFuncao} className="row">
              <input type="hidden" name="ministerio" value={escolhido.id} />
              <input name="nome" required minLength={2} maxLength={80} autoComplete="off" className="campo" aria-label="Nova função" placeholder="Nova função" />
              <button type="submit" className="tbtn tbtn--p">
                Adicionar
              </button>
            </form>
          </div>
        </section>
      )}

      {aba === "ministerios" && admin && <MinisteriosAdmin ator={usuario} />}
    </div>
  );
}
