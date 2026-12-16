"use client";

import { useAvisos } from "./estadoAvisos";
import { textoDoEstado } from "./ChaveAvisos";

/** Mensagem das telas iniciais quando os avisos não estão ativos neste aparelho. */
export function MensagemAvisos() {
  const { estado, enviando, loja } = useAvisos();
  if (estado === "ativo" || estado === "carregando") return null;
  return (
    <div className="alerta alerta--warn aviso-inicio" data-testid="mensagem-avisos">
      {estado === "inativo" ? (
        <>
          <p>Os avisos estão desativados neste aparelho.</p>
          <button type="button" className="btn btn--sm" disabled={enviando} onClick={() => void loja.ativar()}>
            Ativar avisos
          </button>
        </>
      ) : (
        <p>{textoDoEstado(estado)}</p>
      )}
    </div>
  );
}
