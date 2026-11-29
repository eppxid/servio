"use client";

import { useRef, useState } from "react";
import type { Servico } from "@/lib/repertorio/links";
import { BuscaMusica, type SugestaoCliente } from "./BuscaMusica";
import { aplicarLink, LinksMusica, linhasIniciais } from "./LinksMusica";

export type ValoresMusica = {
  titulo: string;
  artista: string | null;
  tom: string | null;
  observacao: string | null;
  links: { provedor: Servico; url: string }[];
};

/** Campos da música (incluir e editar). Título, Artista e links são controlados para a sugestão poder preenchê-los. */
export function FormMusica({ v }: { v?: ValoresMusica }) {
  const [titulo, setTitulo] = useState(v?.titulo ?? "");
  const [artista, setArtista] = useState(v?.artista ?? "");
  const [linhas, setLinhas] = useState(() => linhasIniciais(v?.links));
  const pedido = useRef<AbortController | null>(null);

  const escolher = (s: SugestaoCliente) => {
    pedido.current?.abort();
    setTitulo(s.titulo);
    setArtista(s.artista);
    setLinhas((ls) => s.links.reduce((acc, l) => aplicarLink(acc, l.provedor, l.url), ls));
    // O link do Deezer só é buscado para a sugestão escolhida (não para a lista inteira).
    if (!s.isrc || s.links.some((l) => l.provedor === "deezer")) return;
    const ctl = new AbortController();
    pedido.current = ctl;
    fetch(`/api/musicas/deezer?isrc=${encodeURIComponent(s.isrc)}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { url?: string | null } | null) => {
        if (d?.url) setLinhas((ls) => aplicarLink(ls, "deezer", d.url as string));
      })
      .catch(() => {});
  };

  return (
    <div className="space-y-2">
      <BuscaMusica titulo={titulo} onTitulo={setTitulo} onEscolher={escolher} />
      <div className="grid grid-cols-3 gap-2">
        <input
          name="artista"
          value={artista}
          onChange={(e) => setArtista(e.target.value)}
          placeholder="Artista"
          maxLength={200}
          autoComplete="off"
          className="campo col-span-2"
        />
        <input name="tom" defaultValue={v?.tom ?? ""} placeholder="Tom" maxLength={10} autoComplete="off" className="campo" />
      </div>
      <LinksMusica valor={linhas} onChange={setLinhas} />
      <input name="observacao" defaultValue={v?.observacao ?? ""} placeholder="Observação" maxLength={500} autoComplete="off" className="campo" />
    </div>
  );
}
