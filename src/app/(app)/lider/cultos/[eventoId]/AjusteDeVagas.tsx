"use client";

import { useEffect, useRef, useState } from "react";
import type { ModeloMinisterio } from "../vagas-culto";
import { EditorModelo } from "../../tipos/[recorrenciaId]/EditorModelo";

type Vagas = { funcaoId: number; quantidade: number }[];
type Salvar = (eventoId: number, ministerioId: number, vagas: Vagas) => Promise<{ erro?: string }>;

const assinaturaDe = (vagas: Vagas) =>
  [...vagas]
    .sort((a, b) => a.funcaoId - b.funcaoId)
    .map((v) => `${v.funcaoId}:${v.quantidade}`)
    .join(",");

/**
 * Bloco de vagas do culto. O `EditorModelo` fica na mesma posição com e sem vagas: assim o React
 * não o desmonta quando o primeiro salvamento revalida a página, e a mensagem "Vagas salvas" fica.
 * Se as quantidades mudam sem um salvamento deste editor (ex.: "Copiar vagas"), o editor remonta
 * para mostrar os valores novos, senão "Salvar" apagaria as vagas copiadas.
 */
export function AjusteDeVagas({
  eventoId,
  ministerio,
  temVagas,
  salvar,
}: {
  eventoId: number;
  ministerio: ModeloMinisterio;
  temVagas: boolean;
  salvar: Salvar;
}) {
  const assinatura = assinaturaDe(ministerio.funcoes.map((f) => ({ funcaoId: f.id, quantidade: f.quantidade })));
  const conhecida = useRef(assinatura);
  const proprio = useRef(false);
  const [chave, setChave] = useState(0);
  const [aberto, setAberto] = useState(!temVagas);

  // Sem vagas o bloco fica aberto, e continua aberto depois que as vagas existem.
  useEffect(() => {
    if (!temVagas) setAberto(true);
  }, [temVagas]);

  useEffect(() => {
    if (assinatura === conhecida.current) return;
    conhecida.current = assinatura;
    if (proprio.current) return; // veio do salvamento deste editor: não remonta
    setChave((c) => c + 1);
    setAberto(!temVagas);
  }, [assinatura, temVagas]);

  const salvarDoBloco: Salvar = async (id, ministerioId, vagas) => {
    const anterior = conhecida.current;
    proprio.current = true;
    conhecida.current = assinaturaDe(vagas);
    try {
      const r = await salvar(id, ministerioId, vagas);
      if (r.erro) conhecida.current = anterior;
      return r;
    } catch (erro) {
      conhecida.current = anterior;
      throw erro;
    } finally {
      proprio.current = false;
    }
  };

  return (
    <details open={aberto} style={!temVagas ? { width: "100%" } : undefined} onToggle={(e) => setAberto(e.currentTarget.open)}>
      {/* Sem vagas o resumo some (`hidden`), mas continua renderizado para não surgir o marcador padrão. */}
      <summary hidden={!temVagas} className="tbtn tbtn--soft">
        Ajustar as vagas deste culto
      </summary>
      {/* O `div` fica sempre no lugar; sem vagas ele repete o flex de `.vazio` (título, texto e editor). */}
      <div style={!temVagas ? { display: "flex", flexDirection: "column", alignItems: "center", gap: 10 } : undefined}>
        {!temVagas ? <h2>{ministerio.nome}</h2> : null}
        {!temVagas ? <p>Este culto não tem vagas para {ministerio.nome}.</p> : null}
        <EditorModelo
          key={chave}
          alvoId={eventoId}
          legenda="neste culto"
          ministerio={ministerio}
          salvar={salvarDoBloco}
        />
      </div>
    </details>
  );
}
