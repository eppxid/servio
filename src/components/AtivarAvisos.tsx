"use client";

import { useAvisos } from "./estadoAvisos";
import { textoDoEstado } from "./ChaveAvisos";

/** Cartão "Avisos no celular" do Perfil. Usa o mesmo estado da chave do topo. */
export default function AtivarAvisos() {
  const { estado, enviando, erro, loja } = useAvisos();

  return (
    <section className="card space-y-3" data-tour="perfil-avisos">
      <h2 className="card__title">Avisos no celular</h2>
      {estado === "carregando" && <p className="text-sm text-muted">Verificando…</p>}
      {(estado === "ios-instalar" || estado === "sem-suporte" || estado === "bloqueado") && (
        <p className="text-sm text-muted">{textoDoEstado(estado)}</p>
      )}
      {estado === "inativo" && (
        <button type="button" disabled={enviando} onClick={() => void loja.ativar()} className="btn btn--primary btn--block">
          Ativar avisos
        </button>
      )}
      {estado === "ativo" && (
        <div className="space-y-2">
          <p>
            <span className="chip chip--good">Avisos ativos neste aparelho</span>
          </p>
          <button type="button" disabled={enviando} onClick={() => void loja.desativar()} className="btn btn--block">
            Desativar avisos
          </button>
        </div>
      )}
      {erro && (
        <p role="alert" className="alerta alerta--bad">
          {erro}
        </p>
      )}
    </section>
  );
}
