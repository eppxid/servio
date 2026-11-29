"use client";

import { useId } from "react";
import { NOME, PROVEDORES, type Servico } from "@/lib/repertorio/links";

export type Linha = { chave: number; provedor: Servico; url: string };

const livre = (linhas: Linha[], exceto?: number) =>
  PROVEDORES.filter((p) => !linhas.some((l) => l.chave !== exceto && l.provedor === p));

const novaChave = (linhas: Linha[]) => linhas.reduce((m, l) => Math.max(m, l.chave + 1), 0);

/** Linhas de partida do formulário: os links gravados mais uma linha vazia no primeiro provedor livre. */
export function linhasIniciais(iniciais: { provedor: Servico; url: string }[] = []): Linha[] {
  const base = iniciais.map((l, i) => ({ chave: i, provedor: l.provedor, url: l.url }));
  const primeiro = livre(base)[0];
  return primeiro ? [...base, { chave: base.length, provedor: primeiro, url: "" }] : base;
}

/** Grava o link no provedor: troca a URL da linha dele, ou ocupa a linha vazia, ou acrescenta (sem duplicar o provedor). */
export function aplicarLink(linhas: Linha[], provedor: Servico, url: string): Linha[] {
  if (linhas.some((l) => l.provedor === provedor)) return linhas.map((l) => (l.provedor === provedor ? { ...l, url } : l));
  const vazia = linhas.find((l) => !l.url.trim());
  if (vazia) return linhas.map((l) => (l === vazia ? { ...l, provedor, url } : l));
  return [...linhas, { chave: novaChave(linhas), provedor, url }];
}

/** Lista de links da música: um provedor por linha. Os campos repetidos `linkProvedor`/`linkUrl` vão no `<form>` pai. */
export function LinksMusica({ valor: linhas, onChange }: { valor: Linha[]; onChange: (linhas: Linha[]) => void }) {
  const id = useId();

  const mudar = (chave: number, parte: Partial<Linha>) =>
    onChange(linhas.map((l) => (l.chave === chave ? { ...l, ...parte } : l)));
  const adicionar = () => {
    const primeiro = livre(linhas)[0];
    if (!primeiro) return;
    onChange([...linhas, { chave: novaChave(linhas), provedor: primeiro, url: "" }]);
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
            onClick={() => onChange(linhas.filter((x) => x.chave !== l.chave))}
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
