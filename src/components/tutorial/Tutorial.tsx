"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type JSX } from "react";
import { createPortal } from "react-dom";
import { navegar, tipoDaNavegacao } from "../app/navegar";
import { FOLGA_RECORTE, lerIndice, mesmaRota, movimentoReduzido, posicaoDoCartao, type Retangulo } from "./motor";
import type { Roteiro } from "./tipos";
import s from "./tutorial.module.css";

const EVENTO = "servio:tutorial-abrir";
/** Tempo máximo esperando o alvo aparecer; depois o cartão vai para o centro. */
const ESPERA_ALVO_MS = 4000;
/** Elementos do app travados (inert) enquanto o tutorial está aberto. */
const TRAVAR = ".tabbar, .top, main";

/** Abre o tutorial montado no layout, no passo 1. Sem tutorial montado ou já aberto, não faz nada. */
export function abrirTutorial(): void {
  window.dispatchEvent(new Event(EVENTO));
}

const chaveLs = (chave: string) => "servio:tutorial:" + chave;

function lerLs(chave: string): string | null {
  try {
    return localStorage.getItem(chaveLs(chave));
  } catch {
    return null;
  }
}

function gravarLs(chave: string, indice: number | null) {
  try {
    if (indice === null) localStorage.removeItem(chaveLs(chave));
    else localStorage.setItem(chaveLs(chave), String(indice));
  } catch {
    // Sem localStorage (modo privado, bloqueio): o tutorial segue sem lembrar o passo.
  }
}

/** Altura do rodapé fixo (.tabbar no celular); 0 quando ela não está presa no fundo (desktop). */
function alturaDoRodape() {
  const barra = document.querySelector<HTMLElement>(".tabbar");
  if (!barra || getComputedStyle(barra).position !== "fixed") return 0;
  return Math.max(0, window.innerHeight - barra.getBoundingClientRect().top);
}

/** Retângulo visível do elemento; null se oculto (0×0). */
function retanguloDe(el: Element): Retangulo | null {
  const r = el.getBoundingClientRect();
  return r.width === 0 && r.height === 0 ? null : { top: r.top, left: r.left, width: r.width, height: r.height };
}

export function Tutorial({
  roteiro,
  chave,
  abrirSozinho,
  aoConcluir,
}: {
  roteiro: Roteiro;
  chave: string;
  abrirSozinho: boolean;
  aoConcluir: () => Promise<unknown>;
}): JSX.Element | null {
  const router = useRouter();
  const total = roteiro.length;
  const [aberto, setAberto] = useState(false);
  const [indice, setIndice] = useState(0);
  /** Muda a cada passo mostrado (inclusive reabrir no mesmo índice): navega e procura o alvo uma vez por valor. */
  const [vez, setVez] = useState(0);
  const [procurando, setProcurando] = useState(false);
  const [alvo, setAlvo] = useState<Element | null>(null);
  const [rect, setRect] = useState<Retangulo | null>(null);
  const [tamanho, setTamanho] = useState({ w: 0, h: 0 });
  const [tela, setTela] = useState(() =>
    typeof window === "undefined" ? { w: 0, h: 0, rodape: 0 } : { w: window.innerWidth, h: window.innerHeight, rodape: 0 },
  );
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(false);
  /** Recorte anima só ao trocar de passo; a rolagem desliga para ele não ficar atrás do alvo. */
  const [animar, setAnimar] = useState(false);

  const abertoRef = useRef(false);
  abertoRef.current = aberto;
  const concluiu = useRef(false);
  const salvandoRef = useRef(false);
  const navegouNaVez = useRef(-1);
  const cartaoRef = useRef<HTMLDivElement>(null);
  const voltarRef = useRef<HTMLButtonElement>(null);
  const seguirRef = useRef<HTMLButtonElement>(null);
  const tituloId = useId();

  const roteiroRef = useRef(roteiro);
  roteiroRef.current = roteiro;

  const mostrar = useCallback((i: number) => {
    setIndice(i);
    setVez((v) => v + 1);
    setErro(false);
    // Já no render do passo novo: sem isso, "Seguir" fica ativo por um quadro antes de o efeito marcar a espera.
    const p = roteiroRef.current[i];
    setProcurando(!!p && (!!p.alvo || !mesmaRota(location.pathname + location.search, p.rota)));
  }, []);

  // Abre sozinho ao montar e relê o índice quando a chave muda. Depois de concluir, não reabre nesta montagem.
  useEffect(() => {
    if (total === 0 || concluiu.current) return;
    const salvo = lerIndice(lerLs(chave), total);
    if (abertoRef.current) mostrar(salvo);
    else if (abrirSozinho) {
      mostrar(salvo);
      setAberto(true);
    }
  }, [chave, abrirSozinho, total, mostrar]);

  // Abertura manual: passo 1, índice salvo zerado. Já aberto, ignora.
  useEffect(() => {
    const abrir = () => {
      if (abertoRef.current || total === 0) return;
      gravarLs(chave, 0);
      mostrar(0);
      setAberto(true);
    };
    window.addEventListener(EVENTO, abrir);
    return () => window.removeEventListener(EVENTO, abrir);
  }, [chave, total, mostrar]);

  // Roteiro encolheu com o tutorial aberto: não deixa o índice apontar para fora.
  const i = Math.min(indice, Math.max(0, total - 1));
  const passo = roteiro[i];

  // Trava o app por baixo: inert em topo, abas e conteúdo; Esc não fecha; Tab circula entre Voltar e Seguir.
  useEffect(() => {
    if (!aberto) return;
    const travados = [...document.querySelectorAll<HTMLElement>(TRAVAR)].filter((el) => !el.inert);
    for (const el of travados) el.inert = true;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (e.key !== "Tab") return;
      e.preventDefault();
      const botoes = [voltarRef.current, seguirRef.current].filter((b): b is HTMLButtonElement => !!b && !b.disabled);
      if (botoes.length === 0) return cartaoRef.current?.focus();
      const atual = botoes.indexOf(document.activeElement as HTMLButtonElement);
      const prox = atual < 0 ? 0 : (atual + (e.shiftKey ? -1 : 1) + botoes.length) % botoes.length;
      botoes[prox].focus();
    };
    document.addEventListener("keydown", tecla, true);
    return () => {
      for (const el of travados) el.inert = false;
      document.removeEventListener("keydown", tecla, true);
    };
  }, [aberto]);

  // Passo novo: navega para a rota (uma vez por passo) e espera o alvo por até 4 s.
  useEffect(() => {
    if (!aberto || !passo) return;
    setAlvo(null);
    setRect(null);
    const destino = passo.rota;
    const atual = () => location.pathname + location.search;
    let navegou = false;
    if (!mesmaRota(atual(), destino) && navegouNaVez.current !== vez) {
      navegouNaVez.current = vez;
      navegou = true;
      const para = new URL(destino, location.href).pathname;
      navegar(router, destino, tipoDaNavegacao(location.pathname, para));
    }
    // Passo sem alvo em outra rota também espera a tela chegar antes de liberar "Seguir".
    setProcurando(!!passo.alvo || navegou);
    if (!passo.alvo && !navegou) return;

    const origem = atual();
    const seletor = passo.alvo ? `[data-tour="${CSS.escape(passo.alvo)}"]` : null;
    let fim = false;
    const terminar = (el: Element | null) => {
      if (fim) return;
      fim = true;
      observador.disconnect();
      clearTimeout(limite);
      if (el) el.scrollIntoView({ block: "center", behavior: movimentoReduzido() ? "auto" : "smooth" });
      setAlvo(el);
      // Mede já aqui: com o mesmo alvo do passo anterior, `alvo` não muda e o efeito de medição não roda de novo.
      setRect(el ? retanguloDe(el) : null);
      setAnimar(true);
      setProcurando(false);
    };
    const procurar = () => {
      // Com navegação pedida, o alvo da tela antiga não vale: espera a rota mudar (ou o redirect da página).
      if (navegou && atual() === origem && !mesmaRota(origem, destino)) return;
      if (!seletor) return terminar(null);
      const el = document.querySelector(seletor);
      if (el && retanguloDe(el)) terminar(el);
    };
    const observador = new MutationObserver(procurar);
    const limite = setTimeout(() => terminar(null), ESPERA_ALVO_MS);
    observador.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });
    procurar();
    return () => {
      fim = true;
      observador.disconnect();
      clearTimeout(limite);
    };
    // `vez` muda a cada passo mostrado; `passo` é lido daquele momento.
  }, [aberto, vez]);

  // Acompanha o alvo: rolagem, redimensionamento da janela e do próprio alvo.
  useEffect(() => {
    if (!aberto) return;
    let quadro = 0;
    const medir = () => {
      quadro = 0;
      setTela({ w: window.innerWidth, h: window.innerHeight, rodape: alturaDoRodape() });
      setRect(alvo && alvo.isConnected ? retanguloDe(alvo) : null);
    };
    const agendar = () => {
      if (!quadro) quadro = requestAnimationFrame(medir);
    };
    const rolou = () => {
      setAnimar(false);
      agendar();
    };
    medir();
    window.addEventListener("resize", agendar);
    window.addEventListener("scroll", rolou, { capture: true, passive: true });
    const ro = alvo ? new ResizeObserver(agendar) : null;
    if (alvo) ro?.observe(alvo);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("resize", agendar);
      window.removeEventListener("scroll", rolou, { capture: true });
      ro?.disconnect();
    };
  }, [aberto, alvo]);

  // Tamanho do cartão para posicionar (o texto muda a altura).
  useLayoutEffect(() => {
    const el = cartaoRef.current;
    if (!aberto || !el) return;
    const medir = () => setTamanho((t) => (t.w === el.offsetWidth && t.h === el.offsetHeight ? t : { w: el.offsetWidth, h: el.offsetHeight }));
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [aberto]);

  // Foco em "Seguir" a cada passo (quando liberado); enquanto carrega, no cartão.
  // Espera o cartão ser medido: antes disso ele está com visibility: hidden e não recebe foco.
  const medido = tamanho.w > 0;
  useEffect(() => {
    if (!aberto || !medido || salvando) return;
    if (procurando) cartaoRef.current?.focus();
    else seguirRef.current?.focus();
    // `salvando`: depois de um erro ao concluir, o foco volta para "Concluir".
  }, [aberto, vez, procurando, medido, salvando]);

  if (total === 0 || !aberto || !passo) return null;

  const ultimo = i === total - 1;

  const voltar = () => {
    if (i === 0) return;
    gravarLs(chave, i - 1);
    mostrar(i - 1);
  };

  const seguir = async () => {
    if (!ultimo) {
      gravarLs(chave, i + 1);
      mostrar(i + 1);
      return;
    }
    if (salvandoRef.current) return;
    salvandoRef.current = true;
    setSalvando(true);
    setErro(false);
    try {
      await aoConcluir();
      concluiu.current = true;
      gravarLs(chave, null);
      setAberto(false);
    } catch {
      setErro(true);
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  };

  const reduzido = movimentoReduzido();
  const pos = posicaoDoCartao(rect, tamanho, tela);
  const recorte = rect && {
    top: rect.top - FOLGA_RECORTE,
    left: rect.left - FOLGA_RECORTE,
    width: rect.width + FOLGA_RECORTE * 2,
    height: rect.height + FOLGA_RECORTE * 2,
  };

  return createPortal(
    <>
      {/* Camada que segura cliques e toques: o tutorial é demonstrativo, nada por baixo responde. */}
      <div className={`${s.bloqueio}${recorte ? "" : ` ${s.escuro}`}`} aria-hidden="true" />
      {recorte && <div className={`${s.recorte}${reduzido || !animar ? "" : ` ${s.animado}`}`} style={recorte} aria-hidden="true" />}
      <div
        ref={cartaoRef}
        className={`card ${s.cartao}`}
        style={{ left: pos.x, top: pos.y, visibility: tamanho.w ? "visible" : "hidden" }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        tabIndex={-1}
      >
        <p className={s.progresso}>
          Passo {i + 1} de {total}
        </p>
        <h2 id={tituloId} className={s.titulo}>
          {passo.titulo}
        </h2>
        <p className={s.texto} aria-live="polite">
          {procurando ? "Carregando…" : passo.texto}
        </p>
        {erro && (
          <p className={s.erro} role="alert">
            Não consegui salvar. Toque em Concluir de novo.
          </p>
        )}
        <div className={s.botoes}>
          <button ref={voltarRef} type="button" className="btn" onClick={voltar} disabled={i === 0 || salvando}>
            Voltar
          </button>
          <button ref={seguirRef} type="button" className="btn btn--primary" onClick={seguir} disabled={procurando || salvando}>
            {salvando ? "Salvando…" : ultimo ? "Concluir" : "Seguir"}
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
