"use client";

import { useEffect, useRef, useState } from "react";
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

const BUSCAVEIS: Servico[] = ["spotify", "deezer"];

/** Campos da música (incluir e editar). Título, Artista e links são controlados para a sugestão poder preenchê-los. */
export function FormMusica({ v }: { v?: ValoresMusica }) {
  const [titulo, setTitulo] = useState(v?.titulo ?? "");
  const [artista, setArtista] = useState(v?.artista ?? "");
  const [linhas, setLinhas] = useState(() => linhasIniciais(v?.links));
  const pedido = useRef<AbortController | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const inicial = useRef(v);

  // Depois de "Incluir", o React limpa o <form> com reset(); os campos controlados precisam voltar junto.
  useEffect(() => {
    const form = raiz.current?.closest("form");
    if (!form) return;
    const limpar = () => {
      pedido.current?.abort();
      setTitulo(inicial.current?.titulo ?? "");
      setArtista(inicial.current?.artista ?? "");
      setLinhas(linhasIniciais(inicial.current?.links));
    };
    form.addEventListener("reset", limpar);
    return () => form.removeEventListener("reset", limpar);
  }, []);

  const escolher = (s: SugestaoCliente) => {
    pedido.current?.abort();
    setTitulo(s.titulo);
    setArtista(s.artista);
    // Links de busca que a nova sugestão não traz são de outra faixa: limpa antes de aplicar.
    setLinhas((ls) =>
      s.links.reduce(
        (acc, l) => aplicarLink(acc, l.provedor, l.url),
        ls.map((l) => (BUSCAVEIS.includes(l.provedor) && !s.links.some((x) => x.provedor === l.provedor) ? { ...l, url: "" } : l)),
      ),
    );
    // O link do Deezer só é buscado para a sugestão escolhida (não para a lista inteira).
    if (!s.isrc || s.links.some((l) => l.provedor === "deezer")) return;
    const ctl = new AbortController();
    pedido.current = ctl;
    fetch(`/api/musicas/deezer?isrc=${encodeURIComponent(s.isrc)}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { url?: string | null } | null) => {
        const url = d?.url;
        if (!url || ctl.signal.aborted) return;
        // Não sobrescreve o que o líder já digitou na linha do Deezer nesse meio-tempo.
        setLinhas((ls) => (ls.some((l) => l.provedor === "deezer" && l.url.trim()) ? ls : aplicarLink(ls, "deezer", url)));
      })
      .catch(() => {});
  };

  return (
    <div ref={raiz} className="space-y-2">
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
