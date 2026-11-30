"use client";

import { useId, useState } from "react";
import type { Servico } from "@/lib/repertorio/links";
import { semAcento } from "@/lib/repertorio/validacao";

export type MusicaEscolhivel = {
  id: number;
  titulo: string;
  artista: string | null;
  tom: string | null;
  observacao: string | null;
  links: { provedor: Servico; url: string }[];
};

/** Opções desenhadas de uma vez; o resto aparece pela busca. */
const MAXIMO = 500;

/** Campo "Da biblioteca": busca sem acento na lista do ministério (já ordenada por título). */
export function DaBiblioteca({
  musicas,
  onEscolher,
}: {
  musicas: MusicaEscolhivel[];
  onEscolher: (m: MusicaEscolhivel) => void;
}) {
  const id = useId();
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState(false);
  const [ativo, setAtivo] = useState(-1);

  if (musicas.length === 0) {
    return <p className="text-xs text-muted">A biblioteca deste ministério está vazia.</p>;
  }

  const q = semAcento(busca.trim());
  const achadas = musicas.filter((m) => !q || semAcento(m.titulo).includes(q) || semAcento(m.artista ?? "").includes(q));
  const itens = achadas.slice(0, MAXIMO);

  const fechar = () => {
    setAberta(false);
    setAtivo(-1);
  };
  const escolher = (m: MusicaEscolhivel) => {
    fechar();
    setBusca("");
    onEscolher(m);
  };

  return (
    <div className="relative">
      <input
        value={busca}
        onChange={(e) => {
          setBusca(e.target.value);
          setAberta(true);
          setAtivo(-1);
        }}
        onFocus={() => setAberta(true)}
        onClick={() => setAberta(true)}
        onBlur={fechar}
        onKeyDown={(e) => {
          if (e.key === "Escape" && aberta) {
            e.preventDefault();
            fechar();
          } else if (e.key === "ArrowDown" && itens.length) {
            e.preventDefault();
            setAberta(true);
            setAtivo((a) => (a + 1) % itens.length);
          } else if (e.key === "ArrowUp" && itens.length) {
            e.preventDefault();
            setAtivo((a) => (a <= 0 ? itens.length - 1 : a - 1));
          } else if (e.key === "Enter") {
            e.preventDefault(); // Enter na busca nunca envia o formulário
            if (aberta && itens[ativo]) escolher(itens[ativo]);
          }
        }}
        placeholder="Da biblioteca: buscar música"
        aria-label="Da biblioteca"
        autoComplete="off"
        role="combobox"
        aria-expanded={aberta && itens.length > 0}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={aberta && itens[ativo] ? `${id}-o${ativo}` : undefined}
        className="campo"
      />
      {achadas.length > MAXIMO && (
        <p className="mt-1 text-xs text-muted">
          Mostrando {MAXIMO} de {achadas.length} músicas. Use a busca.
        </p>
      )}
      {aberta && itens.length === 0 && (
        <p role="status" className="mt-1 text-xs text-muted">
          Nenhuma música encontrada na biblioteca.
        </p>
      )}
      {aberta && itens.length > 0 && (
        <ul
          id={`${id}-lista`}
          role="listbox"
          aria-label="Músicas da biblioteca"
          className="absolute inset-x-0 z-30 mt-1 max-h-72 overflow-auto rounded-lg border border-line bg-surface shadow-lg"
        >
          {itens.map((m, n) => (
            <li
              key={m.id}
              id={`${id}-o${n}`}
              role="option"
              aria-selected={n === ativo}
              // O mousedown vem antes do blur do campo: sem isto a lista fecha antes de o clique chegar.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(m)}
              className={`flex cursor-pointer items-center gap-3 px-3 py-2 ${n === ativo ? "bg-well" : ""}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{m.titulo}</span>
                {m.artista && <span className="block truncate text-xs text-muted">{m.artista}</span>}
              </span>
              {m.tom && <span className="chip chip--plain">Tom {m.tom}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
