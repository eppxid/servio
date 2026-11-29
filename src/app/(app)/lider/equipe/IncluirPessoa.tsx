"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { incluirPessoaAcao } from "./actions";
import estilo from "./equipe.module.css";

export interface PessoaIncluivel {
  usuarioId: number;
  nome: string;
  ministerios: string[];
}

const MAXIMO = 8;

function semAcento(texto: string) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function Incluir() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="tbtn tbtn--p" disabled={pending}>
      Incluir
    </button>
  );
}

/** Busca na lista recebida (sem acento nem caixa) e inclui a pessoa escolhida no ministério. */
export function IncluirPessoa({
  ministerioId,
  pessoas,
  admin,
}: {
  ministerioId: number;
  pessoas: PessoaIncluivel[];
  admin: boolean;
}) {
  const [busca, setBusca] = useState("");
  const [escolhida, setEscolhida] = useState<PessoaIncluivel | null>(null);
  const termo = semAcento(busca.trim());
  const achadas = termo ? pessoas.filter((p) => semAcento(p.nome).includes(termo)).slice(0, MAXIMO) : [];

  return (
    <div className={estilo.bloco}>
      {escolhida ? (
        <form action={incluirPessoaAcao} className={estilo.bloco}>
          <input type="hidden" name="ministerio" value={ministerioId} />
          <input type="hidden" name="usuario" value={escolhida.usuarioId} />
          <p>
            <b>{escolhida.nome}</b>
          </p>
          {admin && (
            <select name="papel" defaultValue="voluntario" className="campo" aria-label="Incluir como">
              <option value="voluntario">Voluntário</option>
              <option value="lider">Líder do ministério</option>
            </select>
          )}
          <div className={estilo.acoes}>
            <button type="button" className="tbtn" onClick={() => setEscolhida(null)}>
              Trocar pessoa
            </button>
            <Incluir />
          </div>
        </form>
      ) : (
        <>
          <input
            type="search"
            className="campo"
            aria-label="Buscar pessoa cadastrada"
            placeholder="Buscar pelo nome"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            autoComplete="off"
          />
          {termo && achadas.length === 0 && <p>Ninguém encontrado.</p>}
          {achadas.map((p) => (
            <button
              key={p.usuarioId}
              type="button"
              className="tbtn tbtn--soft"
              onClick={() => {
                setEscolhida(p);
                setBusca("");
              }}
            >
              {p.nome}
              {p.ministerios.length > 0 && ` · ${p.ministerios.join(", ")}`}
            </button>
          ))}
        </>
      )}
    </div>
  );
}
