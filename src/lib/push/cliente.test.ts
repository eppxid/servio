import { describe, expect, it, vi } from "vitest";
import {
  ERRO_ATIVAR,
  ERRO_DESATIVAR,
  ERRO_NAO_CONFIGURADO,
  ERRO_SALVAR,
  criarLojaAvisos,
  detectarEstado,
  type Ambiente,
  type InscricaoPush,
} from "./cliente";

const CHAVE = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

function inscricao(sobre: Partial<InscricaoPush> = {}): InscricaoPush {
  return {
    endpoint: "https://push.exemplo/abc",
    toJSON: () => ({ endpoint: "https://push.exemplo/abc", keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: vi.fn(async () => true),
    ...sobre,
  };
}

function ambiente(sobre: Partial<Ambiente> & { atual?: InscricaoPush | null; subscribe?: () => Promise<InscricaoPush> } = {}) {
  let atual = sobre.atual ?? null;
  const subscribe = vi.fn(sobre.subscribe ?? (async () => (atual = inscricao())));
  const amb: Ambiente = {
    suporte: () => ({ ios: false, standalone: false, serviceWorker: true, push: true, notificacao: true }),
    permissao: () => "default",
    pedirPermissao: vi.fn(async () => "granted" as NotificationPermission),
    registro: async () => ({ pushManager: { getSubscription: async () => atual, subscribe } }),
    fetch: vi.fn(async () => ({ ok: true })),
    chaveVapid: CHAVE,
    ...sobre,
  };
  return { amb, subscribe };
}

describe("detectarEstado", () => {
  it("cobre cada estado", async () => {
    const sup = { ios: false, standalone: false, serviceWorker: true, push: true, notificacao: true };
    expect(await detectarEstado(ambiente({ suporte: () => ({ ...sup, ios: true }) }).amb)).toBe("ios-instalar");
    expect(await detectarEstado(ambiente({ suporte: () => ({ ...sup, ios: true, standalone: true }) }).amb)).toBe("inativo");
    expect(await detectarEstado(ambiente({ suporte: () => ({ ...sup, push: false }) }).amb)).toBe("sem-suporte");
    expect(await detectarEstado(ambiente({ permissao: () => "denied" }).amb)).toBe("bloqueado");
    expect(await detectarEstado(ambiente().amb)).toBe("inativo");
    expect(await detectarEstado(ambiente({ atual: inscricao() }).amb)).toBe("ativo");
  });

  it("registro que rejeita ou passa do limite vira inativo", async () => {
    const rejeita = ambiente({ registro: () => Promise.reject(new Error("x")) }).amb;
    expect(await detectarEstado(rejeita)).toBe("inativo");
    const travado = ambiente({ registro: () => new Promise(() => {}), limiteRegistroMs: 10 }).amb;
    expect(await detectarEstado(travado)).toBe("inativo");
  });
});

describe("ativar", () => {
  it("ativa: pede permissão, assina e grava no servidor", async () => {
    const { amb } = ambiente();
    const loja = criarLojaAvisos(amb);
    await loja.ativar();
    expect(loja.obter()).toMatchObject({ estado: "ativo", erro: "", enviando: false });
    expect(amb.fetch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(amb.fetch).mock.calls[0][1].method).toBe("POST");
  });

  it("chama requestPermission antes de qualquer await", () => {
    const { amb } = ambiente();
    void criarLojaAvisos(amb).ativar();
    expect(amb.pedirPermissao).toHaveBeenCalledTimes(1);
  });

  it("2 chamadas seguidas geram 1 requestPermission e 1 POST", async () => {
    const { amb } = ambiente();
    const loja = criarLojaAvisos(amb);
    await Promise.all([loja.ativar(), loja.ativar()]);
    expect(amb.pedirPermissao).toHaveBeenCalledTimes(1);
    expect(amb.fetch).toHaveBeenCalledTimes(1);
  });

  it("sem chave VAPID mostra o erro e não pede permissão", async () => {
    const { amb } = ambiente({ chaveVapid: undefined });
    const loja = criarLojaAvisos(amb);
    await loja.ativar();
    expect(loja.obter().erro).toBe(ERRO_NAO_CONFIGURADO);
    expect(amb.pedirPermissao).not.toHaveBeenCalled();
  });

  it("permissão default fica inativo e denied fica bloqueado, sem erro", async () => {
    const a = ambiente({ pedirPermissao: vi.fn(async () => "default" as NotificationPermission) });
    const la = criarLojaAvisos(a.amb);
    await la.ativar();
    expect(la.obter()).toMatchObject({ estado: "inativo", erro: "" });
    const b = ambiente({ pedirPermissao: vi.fn(async () => "denied" as NotificationPermission) });
    const lb = criarLojaAvisos(b.amb);
    await lb.ativar();
    expect(lb.obter()).toMatchObject({ estado: "bloqueado", erro: "" });
  });

  it("registro ou subscribe que rejeitam voltam a inativo com erro", async () => {
    const a = criarLojaAvisos(ambiente({ registro: () => Promise.reject(new Error("x")) }).amb);
    await a.ativar();
    expect(a.obter()).toMatchObject({ estado: "inativo", erro: ERRO_ATIVAR });
    const b = criarLojaAvisos(ambiente({ subscribe: () => Promise.reject(new Error("y")) }).amb);
    await b.ativar();
    expect(b.obter()).toMatchObject({ estado: "inativo", erro: ERRO_ATIVAR });
  });

  it("POST com erro (resposta ruim ou sem rede) cancela a inscrição local", async () => {
    for (const fetch of [vi.fn(async () => ({ ok: false })), vi.fn(() => Promise.reject(new Error("rede")))]) {
      const nova = inscricao();
      const { amb } = ambiente({ fetch, subscribe: async () => nova });
      const loja = criarLojaAvisos(amb);
      await loja.ativar();
      expect(loja.obter()).toMatchObject({ estado: "inativo", erro: ERRO_SALVAR });
      expect(nova.unsubscribe).toHaveBeenCalledTimes(1);
    }
  });

  it("unsubscribe que falha na limpeza mantém o erro do POST", async () => {
    const nova = inscricao({ unsubscribe: vi.fn(() => Promise.reject(new Error("x"))) });
    const { amb } = ambiente({ fetch: vi.fn(async () => ({ ok: false })), subscribe: async () => nova });
    const loja = criarLojaAvisos(amb);
    await loja.ativar();
    expect(loja.obter()).toMatchObject({ estado: "inativo", erro: ERRO_SALVAR });
  });
});

describe("desativar", () => {
  it("desativa: DELETE e unsubscribe", async () => {
    const atual = inscricao();
    const { amb } = ambiente({ atual });
    const loja = criarLojaAvisos(amb);
    await loja.desativar();
    expect(loja.obter()).toMatchObject({ estado: "inativo", erro: "" });
    expect(vi.mocked(amb.fetch).mock.calls[0][1].method).toBe("DELETE");
    expect(atual.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("DELETE com erro mantém a inscrição local e o estado ativo", async () => {
    const atual = inscricao();
    const loja = criarLojaAvisos(ambiente({ atual, fetch: vi.fn(async () => ({ ok: false })) }).amb);
    await loja.detectar();
    await loja.desativar();
    expect(loja.obter()).toMatchObject({ estado: "ativo", erro: ERRO_DESATIVAR });
    expect(atual.unsubscribe).not.toHaveBeenCalled();
  });

  it("DELETE ok com unsubscribe falho fica inativo com erro", async () => {
    const atual = inscricao({ unsubscribe: vi.fn(() => Promise.reject(new Error("x"))) });
    const loja = criarLojaAvisos(ambiente({ atual }).amb);
    await loja.desativar();
    expect(loja.obter()).toMatchObject({ estado: "inativo", erro: ERRO_DESATIVAR });
  });

  it("sem inscrição local fica inativo sem erro", async () => {
    const { amb } = ambiente();
    const loja = criarLojaAvisos(amb);
    await loja.desativar();
    expect(loja.obter()).toMatchObject({ estado: "inativo", erro: "" });
    expect(amb.fetch).not.toHaveBeenCalled();
  });
});

describe("loja", () => {
  it("detecção que termina durante um envio é descartada", async () => {
    let liberar!: (v: InscricaoPush | null) => void;
    const lenta = new Promise<InscricaoPush | null>((r) => (liberar = r));
    const { amb } = ambiente();
    amb.registro = async () => ({ pushManager: { getSubscription: () => lenta, subscribe: async () => inscricao() } });
    const loja = criarLojaAvisos(amb);
    const det = loja.detectar();
    await loja.ativar();
    expect(loja.obter().estado).toBe("ativo");
    liberar(null);
    await det;
    expect(loja.obter().estado).toBe("ativo");
  });

  it("alternar nos estados sem ação abre e fecha o texto; limpar fecha", async () => {
    const loja = criarLojaAvisos(ambiente({ permissao: () => "denied" }).amb);
    await loja.detectar();
    await loja.alternar();
    expect(loja.obter().textoAberto).toBe(true);
    await loja.alternar();
    expect(loja.obter().textoAberto).toBe(false);
    await loja.alternar();
    loja.limpar();
    expect(loja.obter().textoAberto).toBe(false);
  });

  it("avisa os ouvintes a cada mudança", async () => {
    const loja = criarLojaAvisos(ambiente().amb);
    const ouvinte = vi.fn();
    const sair = loja.assinar(ouvinte);
    await loja.detectar();
    expect(ouvinte).toHaveBeenCalled();
    sair();
  });
});
