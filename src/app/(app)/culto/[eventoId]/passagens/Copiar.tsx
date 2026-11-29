"use client";

import { useState } from "react";

export function Copiar({ texto }: { texto: string }) {
  const [estado, setEstado] = useState<"Copiar" | "Copiado" | "Não copiou">("Copiar");
  return (
    <button
      type="button"
      className="btn btn--sm"
      aria-label={estado === "Copiar" ? `Copiar ${texto}` : undefined}
      onClick={async () => {
        // `clipboard` não existe fora de HTTPS e o navegador pode negar a permissão.
        try {
          await navigator.clipboard.writeText(texto);
          setEstado("Copiado");
        } catch {
          setEstado("Não copiou");
        }
      }}
    >
      {estado}
    </button>
  );
}
