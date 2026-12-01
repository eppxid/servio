"use client";

import { useEffect } from "react";

/** Apaga o cookie do link recém-gerado depois que a tela o leu (Server Component não apaga cookie). */
export function ApagarLinkNovo() {
  useEffect(() => {
    void fetch("/lider/equipe/link-novo", { method: "DELETE" }).catch(() => undefined);
  }, []);
  return null;
}
