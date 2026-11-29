"use client";

import { useEffect, useId, useRef, useState } from "react";
import { NOME } from "@/lib/repertorio/links";

export type SugestaoCliente = {
  titulo: string;
  artista: string;
  capa: string | null;
  isrc: string | null;
  links: { provedor: "spotify" | "deezer"; url: string }[];
};

const ATRASO_MS = 350;

/** Campo Título com sugestões de música (Spotify/Deezer). O líder pode ignorar a lista e digitar livre. */
export function BuscaMusica({
  titulo,
  onTitulo,
  onEscolher,
}: {
  titulo: string;
  onTitulo: (valor: string) => void;
  onEscolher: (s: SugestaoCliente) => void;
}) {
  const id = useId();
  const [lista, setLista] = useState<SugestaoCliente[] | null>(null); // null = fechada
  const [ativo, setAtivo] = useState(-1);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pedido = useRef<AbortController | null>(null);

  const cancelar = () => {
    if (espera.current) clearTimeout(espera.current);
    pedido.current?.abort();
  };
  useEffect(() => cancelar, []);

  const fechar = () => {
    cancelar();
    setLista(null);
    setAtivo(-1);
  };

  const buscar = (q: string) => {
    cancelar();
    setAtivo(-1);
    if (q.trim().length < 3) {
      setLista(null);
      return;
    }
    espera.current = setTimeout(async () => {
      const ctl = new AbortController();
      pedido.current = ctl;
      try {
        const r = await fetch(`/api/musicas/busca?q=${encodeURIComponent(q.trim())}`, { signal: ctl.signal });
        const d = r.ok ? ((await r.json()) as { sugestoes?: SugestaoCliente[] }) : null;
        setLista(d?.sugestoes ?? []);
        setAtivo(-1);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setLista([]);
      }
    }, ATRASO_MS);
  };

  const escolher = (s: SugestaoCliente) => {
    fechar();
    onEscolher(s);
  };

  const aberta = lista !== null;
  const itens = lista ?? [];

  return (
    <div className="relative">
      <input
        name="titulo"
        value={titulo}
        onChange={(e) => {
          onTitulo(e.target.value);
          buscar(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && aberta) {
            e.preventDefault();
            fechar();
          } else if (e.key === "ArrowDown" && itens.length) {
            e.preventDefault();
            setAtivo((a) => (a + 1) % itens.length);
          } else if (e.key === "ArrowUp" && itens.length) {
            e.preventDefault();
            setAtivo((a) => (a <= 0 ? itens.length - 1 : a - 1));
          } else if (e.key === "Enter" && aberta && ativo >= 0 && itens[ativo]) {
            e.preventDefault(); // escolher a sugestão não envia o formulário
            escolher(itens[ativo]);
          }
        }}
        onBlur={fechar}
        placeholder="Título"
        required
        maxLength={200}
        autoComplete="off"
        role="combobox"
        aria-expanded={aberta && itens.length > 0}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={aberta && ativo >= 0 && ativo < itens.length ? `${id}-o${ativo}` : undefined}
        className="campo"
      />
      {aberta && itens.length === 0 && (
        <p role="status" className="mt-1 text-xs text-muted">
          Sem sugestões agora. Preencha à mão.
        </p>
      )}
      {aberta && itens.length > 0 && (
        <ul
          id={`${id}-lista`}
          role="listbox"
          aria-label="Sugestões de música"
          className="absolute inset-x-0 z-20 mt-1 max-h-72 overflow-auto rounded-lg border border-line bg-surface shadow-lg"
        >
          {itens.map((s, n) => (
            <li
              key={`${s.titulo}|${s.artista}|${n}`}
              id={`${id}-o${n}`}
              role="option"
              aria-selected={n === ativo}
              // O mousedown vem antes do blur do campo: sem isto a lista fecha antes de o clique chegar.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(s)}
              className={`flex cursor-pointer items-center gap-3 px-3 py-2 ${n === ativo ? "bg-well" : ""}`}
            >
              {s.capa ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.capa} alt="" width={40} height={40} loading="lazy" className="size-10 shrink-0 rounded object-cover" />
              ) : (
                <span className="size-10 shrink-0 rounded bg-well" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{s.titulo}</span>
                {s.artista && <span className="block truncate text-xs text-muted">{s.artista}</span>}
              </span>
              {s.links[0] && <span className="chip chip--plain">{NOME[s.links[0].provedor]}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
