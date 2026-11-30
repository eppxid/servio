"use client";

import { useEffect, useRef, useState } from "react";
import type { Servico } from "@/lib/repertorio/links";
import { BuscaMusica, type SugestaoCliente } from "./BuscaMusica";
import { DaBiblioteca, type MusicaEscolhivel } from "./DaBiblioteca";
import { aplicarLink, LinksMusica, linhasIniciais, type Linha } from "./LinksMusica";

export type ValoresMusica = {
  titulo: string;
  artista: string | null;
  tom: string | null;
  bpm?: number | null;
  observacao: string | null;
  links: { provedor: Servico; url: string }[];
};

const BUSCAVEIS: Servico[] = ["spotify", "deezer"];

const preenchidos = (linhas: Linha[]) => JSON.stringify(linhas.filter((l) => l.url.trim()).map((l) => [l.provedor, l.url]));

/**
 * Campos da música (incluir e editar, no culto e na biblioteca). Os campos que uma escolha preenche são controlados.
 * `biblioteca` (só na inclusão no culto) liga o campo "Da biblioteca" e o "Salvar na biblioteca"; `comBpm` é da biblioteca.
 * Os campos partem de `v` só na montagem: quem edita passa uma `key` que muda com os valores.
 */
export function FormMusica({
  v,
  biblioteca,
  comBpm,
}: {
  v?: ValoresMusica;
  biblioteca?: MusicaEscolhivel[];
  comBpm?: boolean;
}) {
  const [titulo, setTitulo] = useState(v?.titulo ?? "");
  const [artista, setArtista] = useState(v?.artista ?? "");
  const [tom, setTom] = useState(v?.tom ?? "");
  const [observacao, setObservacao] = useState(v?.observacao ?? "");
  const [linhas, setLinhas] = useState(() => linhasIniciais(v?.links));
  const [musicaId, setMusicaId] = useState<number | null>(null);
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
      setTom(inicial.current?.tom ?? "");
      setObservacao(inicial.current?.observacao ?? "");
      setLinhas(linhasIniciais(inicial.current?.links));
      setMusicaId(null);
    };
    form.addEventListener("reset", limpar);
    return () => form.removeEventListener("reset", limpar);
  }, []);

  // O servidor copia a música da biblioteca e ignora estes campos; mexer neles desfaz a escolha. O tom é do dia.
  const mudar = (definir: (valor: string) => void) => (valor: string) => {
    definir(valor);
    setMusicaId(null);
  };
  const mudarLinks = (novas: Linha[]) => {
    if (preenchidos(novas) !== preenchidos(linhas)) setMusicaId(null);
    setLinhas(novas);
  };

  const daBiblioteca = (m: MusicaEscolhivel) => {
    pedido.current?.abort();
    setMusicaId(m.id);
    setTitulo(m.titulo);
    setArtista(m.artista ?? "");
    setTom(m.tom ?? "");
    setObservacao(m.observacao ?? "");
    setLinhas(linhasIniciais(m.links));
  };

  const escolher = (s: SugestaoCliente) => {
    pedido.current?.abort();
    setMusicaId(null);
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
      {biblioteca && <DaBiblioteca musicas={biblioteca} onEscolher={daBiblioteca} />}
      {musicaId !== null && (
        <>
          <input type="hidden" name="musicaId" value={musicaId} />
          <p role="status" className="text-xs text-muted">
            Música da biblioteca. O tom vale só para este culto.
          </p>
        </>
      )}
      <BuscaMusica titulo={titulo} onTitulo={mudar(setTitulo)} onEscolher={escolher} />
      <div className={`grid gap-2 ${comBpm ? "grid-cols-4" : "grid-cols-3"}`}>
        <input
          name="artista"
          value={artista}
          onChange={(e) => mudar(setArtista)(e.target.value)}
          placeholder="Artista"
          maxLength={200}
          autoComplete="off"
          className="campo col-span-2"
        />
        <input
          name="tom"
          value={tom}
          onChange={(e) => setTom(e.target.value)}
          placeholder="Tom"
          maxLength={10}
          autoComplete="off"
          className="campo"
        />
        {comBpm && (
          <input
            name="bpm"
            defaultValue={v?.bpm ?? ""}
            placeholder="BPM"
            aria-label="BPM"
            inputMode="numeric"
            maxLength={3}
            autoComplete="off"
            className="campo"
          />
        )}
      </div>
      <LinksMusica valor={linhas} onChange={mudarLinks} />
      <input
        name="observacao"
        value={observacao}
        onChange={(e) => mudar(setObservacao)(e.target.value)}
        placeholder="Observação"
        maxLength={500}
        autoComplete="off"
        className="campo"
      />
      {biblioteca && musicaId === null && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="salvarNaBiblioteca" value="1" defaultChecked />
          Salvar na biblioteca
        </label>
      )}
    </div>
  );
}
