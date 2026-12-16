"use client";

import { useSyncExternalStore } from "react";
import {
  INSTANTANEO_INICIAL,
  criarLojaAvisos,
  type Ambiente,
  type InstantaneoAvisos,
  type LojaAvisos,
} from "@/lib/push/cliente";

/** Liga o navegador real à lógica de `lib/push/cliente`. */
function ambienteReal(): Ambiente {
  return {
    suporte: () => ({
      ios: /iPad|iPhone|iPod/.test(navigator.userAgent),
      standalone:
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as unknown as { standalone?: boolean }).standalone === true,
      serviceWorker: "serviceWorker" in navigator,
      push: "PushManager" in window,
      notificacao: "Notification" in window,
    }),
    permissao: () => Notification.permission,
    pedirPermissao: () => Notification.requestPermission(),
    registro: async () => {
      await navigator.serviceWorker.register("/sw.js");
      return navigator.serviceWorker.ready;
    },
    fetch: (url, init) => fetch(url, init),
    chaveVapid: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  };
}

let loja: LojaAvisos | undefined;

/** Uma única loja por aba: a chave do topo, a mensagem e o cartão do Perfil leem o mesmo estado. */
export function lojaAvisos(): LojaAvisos {
  return (loja ??= criarLojaAvisos(ambienteReal()));
}

// Funções estáveis: o React só reassina quando a referência muda.
const assinar = (fn: () => void) => lojaAvisos().assinar(fn);
const obter = () => lojaAvisos().obter();
const noServidor = () => INSTANTANEO_INICIAL;

export function useAvisos(): InstantaneoAvisos & { loja: LojaAvisos } {
  const instantaneo = useSyncExternalStore(assinar, obter, noServidor);
  return { ...instantaneo, loja: lojaAvisos() };
}
