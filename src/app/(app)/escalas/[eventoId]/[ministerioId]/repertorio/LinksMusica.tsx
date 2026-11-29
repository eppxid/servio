"use client";

import { useId, useState } from "react";
import { NOME, PROVEDORES, type Servico } from "@/lib/repertorio/links";

type Linha = { chave: number; provedor: Servico; url: string };

const livre = (linhas: Linha[], exceto?: number) =>
  PROVEDORES.filter((p) => !linhas.some((l) => l.chave !== exceto && l.provedor === p));

/** Lista de links da música: um provedor por linha. Os campos repetidos `linkProvedor`/`linkUrl` vão no `<form>` pai. */
export function LinksMusica({ iniciais = [] }: { iniciais?: { provedor: Servico; url: string }[] }) {
  const id = useId();
  const [proxima, setProxima] = useState(iniciais.length + 1);
  const [linhas, setLinhas] = useState<Linha[]>(() => {
    const base = iniciais.map((l, i) => ({ chave: i, provedor: l.provedor, url: l.url }));
    const primeiro = livre(base)[0];
    return primeiro ? [...base, { chave: iniciais.length, provedor: primeiro, url: "" }] : base;
  });

  const mudar = (chave: number, parte: Partial<Linha>) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...parte } : l)));
  const adicionar = () => {
    const primeiro = livre(linhas)[0];
    if (!primeiro) return;
    setLinhas([...linhas, { chave: proxima, provedor: primeiro, url: "" }]);
    setProxima(proxima + 1);
  };

  return (
    <div className="space-y-2">
      {linhas.map((l, n) => (
        <div key={l.chave} className="flex flex-wrap gap-2">
          <select
            id={`${id}-p${l.chave}`}
            name="linkProvedor"
            aria-label={`Provedor do link ${n + 1}`}
            value={l.provedor}
            onChange={(e) => mudar(l.chave, { provedor: e.target.value as Servico })}
            className="campo w-auto"
          >
            {livre(linhas, l.chave).map((p) => (
              <option key={p} value={p}>
                {NOME[p]}
              </option>
            ))}
          </select>
          <input
            id={`${id}-u${l.chave}`}
            name="linkUrl"
            aria-label={`Link ${n + 1}`}
            value={l.url}
            onChange={(e) => mudar(l.chave, { url: e.target.value })}
            placeholder={`Link do ${NOME[l.provedor]}`}
            inputMode="url"
            autoCapitalize="none"
            autoComplete="off"
            className="campo min-w-0 flex-1 basis-40"
          />
          <button
            type="button"
            className="btn btn--sm"
            aria-label={`Remover o ${n + 1}º link`}
            onClick={() => setLinhas(linhas.filter((x) => x.chave !== l.chave))}
          >
            Remover
          </button>
        </div>
      ))}
      {livre(linhas).length > 0 && (
        <button type="button" className="btn btn--sm" onClick={adicionar}>
          + Adicionar link
        </button>
      )}
    </div>
  );
}
