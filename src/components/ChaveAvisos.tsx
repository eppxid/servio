"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { IconeApp } from "@/components/app/icones";
import { INICIO_DO_MODO } from "@/components/app/modo-comum";
import { useAvisos } from "./estadoAvisos";

/** Telas iniciais (voluntário e líder): `INICIO_DO_MODO`, sem query nem subrota. */
export function ehTelaInicial(caminho: string): boolean {
  return Object.values(INICIO_DO_MODO).includes(caminho);
}

/** Chave "Avisos" do topo, ao lado da foto. Também detecta o estado ao montar a casca e ao voltar à aba. */
export function ChaveAvisos() {
  const { estado, enviando, loja } = useAvisos();

  useEffect(() => {
    void loja.detectar();
    const aoVoltar = () => {
      if (document.visibilityState === "visible") void loja.detectar();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [loja]);

  const ligada = estado === "ativo";
  return (
    <button
      type="button"
      role="switch"
      aria-label="Avisos"
      aria-checked={ligada}
      disabled={estado === "carregando" || enviando}
      onClick={() => void loja.alternar()}
      className={`modo modo--avisos${ligada ? " is-on" : ""}`}
    >
      <IconeApp nome="sino" />
      <i aria-hidden="true" />
    </button>
  );
}

/** Texto do estado (toque na chave) e erro, num só lugar sob o topo. Fora de `/perfil` (o cartão mostra). */
export function TextoSobTopo() {
  const caminho = usePathname();
  const { estado, erro, textoAberto, loja } = useAvisos();

  useEffect(() => {
    loja.limpar();
  }, [caminho, loja]);

  const perfil = caminho === "/perfil" || caminho.startsWith("/perfil/");
  if (perfil) return null;
  if (erro) {
    return (
      <p role="alert" className="alerta alerta--bad top__aviso">
        {erro}
      </p>
    );
  }
  if (!textoAberto || ehTelaInicial(caminho)) return null;
  return <p className="alerta alerta--warn top__aviso">{textoDoEstado(estado)}</p>;
}

export function textoDoEstado(estado: string): string {
  switch (estado) {
    case "ios-instalar":
      return "No iPhone, instale o app para receber avisos: toque em Compartilhar > Adicionar à Tela de Início e abra o app pelo ícone.";
    case "bloqueado":
      return "Os avisos estão bloqueados. Libere nas configurações do navegador para este site.";
    case "sem-suporte":
      return "Este navegador não suporta avisos.";
    default:
      return "";
  }
}
