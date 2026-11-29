"use client";

import { useState } from "react";
import { NOME, type Servico } from "@/lib/repertorio/links";

type Embutivel = Extract<Servico, "spotify" | "deezer" | "youtube">;

/** Player embutido: o iframe só entra na página depois do toque no botão. */
export function Player({ embeds }: { embeds: { provedor: Embutivel; url: string }[] }) {
  const [aberto, setAberto] = useState<Embutivel | null>(null);
  const atual = embeds.find((e) => e.provedor === aberto);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {embeds.map((e) => (
          <button
            key={e.provedor}
            type="button"
            className="btn btn--sm"
            onClick={() => setAberto(aberto === e.provedor ? null : e.provedor)}
          >
            {e.provedor === "youtube" ? "Ver" : "Ouvir"} no {NOME[e.provedor]}
          </button>
        ))}
      </div>
      {atual && (
        <iframe
          src={atual.url}
          title="Player"
          width="100%"
          height={atual.provedor === "spotify" ? 152 : 150}
          allow="encrypted-media"
          allowFullScreen={atual.provedor === "youtube"}
          loading="lazy"
          className={
            atual.provedor === "youtube"
              ? "aspect-video h-auto rounded-[var(--r-tile)] border-0"
              : "rounded-[var(--r-tile)] border-0"
          }
        />
      )}
    </div>
  );
}
