"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { concluirTutorialAcao } from "@/lib/tutorial/acoes";
import { deveAbrirSozinho } from "./abertura";
import { Tutorial, abrirTutorial } from "./Tutorial";
import type { Roteiro } from "./tipos";

/** Monta o tutorial do perfil no layout do app e abre no 1º acesso (ou ao sair do assistente). */
export function TutorialDoApp({ roteiro, chave, pendente }: { roteiro: Roteiro; chave: string; pendente: boolean }) {
  const caminho = usePathname();
  const [concluido, setConcluido] = useState(false);
  const abriu = useRef(false);
  // Fora do assistente já na 1ª renderização, o próprio componente abre e retoma o passo salvo.
  const [inicial] = useState(() => deveAbrirSozinho({ pendente, concluido: false, caminho }));
  const abrir = deveAbrirSozinho({ pendente, concluido, caminho });

  // Vindo do assistente: abre uma vez, no passo 1 (abrirTutorial zera o índice salvo).
  useEffect(() => {
    if (inicial || abriu.current || !abrir) return;
    abriu.current = true;
    abrirTutorial();
  }, [inicial, abrir]);

  return (
    <Tutorial
      roteiro={roteiro}
      chave={chave}
      abrirSozinho={inicial && !concluido}
      aoConcluir={async () => {
        const r = await concluirTutorialAcao();
        setConcluido(true);
        return r;
      }}
    />
  );
}
