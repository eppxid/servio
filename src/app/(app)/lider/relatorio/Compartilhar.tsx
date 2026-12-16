"use client";

import { useState } from "react";

interface Props {
  texto: string;
  hrefWhatsApp: string;
  mes: string;
  ministerioId: number;
  ministerioNome: string;
  temCultos: boolean;
  /** Nome do ministério no grupo, quando há mais de um Compartilhar na página. */
  rotulo?: string;
}

const linha = { display: "flex", flexWrap: "wrap", gap: 8 } as const;

function baixar(arquivo: File) {
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement("a");
  a.href = url;
  a.download = arquivo.name;
  a.click();
  // Revogar na mesma volta cancela o download em alguns navegadores.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function Compartilhar({ texto, hrefWhatsApp, mes, ministerioId, ministerioNome, temCultos, rotulo }: Props) {
  const [gerando, setGerando] = useState(false);
  const [aviso, setAviso] = useState("");

  if (!temCultos) return null;

  async function compartilharImagem() {
    setGerando(true);
    setAviso("");
    try {
      const res = await fetch(`/lider/relatorio/imagem?mes=${mes}&ministerio=${ministerioId}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const arquivo = new File([await res.blob()], `escala-${ministerioId}-${mes}.png`, { type: "image/png" });
      if (!navigator.canShare?.({ files: [arquivo] })) return baixar(arquivo);
      try {
        await navigator.share({ files: [arquivo], title: `Escala ${ministerioNome}` });
      } catch (erro) {
        // Safari no iPhone: a permissão do toque pode vencer enquanto a imagem é gerada.
        if ((erro as { name?: string }).name !== "NotAllowedError") throw erro;
        baixar(arquivo);
      }
    } catch (erro) {
      // AbortError: a pessoa fechou a folha de compartilhamento.
      if ((erro as { name?: string }).name !== "AbortError") setAviso("Não foi possível gerar a imagem");
    } finally {
      setGerando(false);
    }
  }

  async function copiarTexto() {
    try {
      await navigator.clipboard.writeText(texto);
      setAviso("Copiado");
    } catch {
      setAviso("Não foi possível copiar o texto");
    }
  }

  return (
    <div role="group" aria-label={`Compartilhar escala${rotulo ? ` ${rotulo}` : ""}`}>
      <div style={linha}>
        <button type="button" className="tbtn tbtn--p" disabled={gerando} onClick={compartilharImagem}>
          {gerando ? "Gerando…" : "Compartilhar imagem"}
        </button>
        <button type="button" className="tbtn tbtn--soft" disabled={gerando} onClick={copiarTexto}>
          Copiar texto
        </button>
        <a className="tbtn" href={hrefWhatsApp} target="_blank" rel="noopener noreferrer">
          WhatsApp
        </a>
      </div>
      {/* Sempre no DOM: leitor de tela só anuncia mudança em região que já existe. */}
      <p role="status" className="muted">
        {aviso}
      </p>
    </div>
  );
}
