/**
 * Lógica dos avisos no aparelho (detectar, ativar, desativar). Sem React e sem acesso direto
 * ao navegador: as APIs entram pelo `Ambiente`, para testar no vitest.
 */

export type EstadoAvisos = "carregando" | "sem-suporte" | "ios-instalar" | "bloqueado" | "inativo" | "ativo";

export const ERRO_NAO_CONFIGURADO = "Avisos não configurados no servidor.";
export const ERRO_SALVAR = "Não foi possível salvar a inscrição.";
export const ERRO_DESATIVAR = "Não foi possível desativar os avisos.";
export const ERRO_ATIVAR = "Não foi possível ativar os avisos.";

export interface InscricaoPush {
  endpoint: string;
  toJSON(): unknown;
  unsubscribe(): Promise<boolean>;
}

export interface RegistroPush {
  pushManager: {
    getSubscription(): Promise<InscricaoPush | null>;
    subscribe(opcoes: { userVisibleOnly: boolean; applicationServerKey: Uint8Array<ArrayBuffer> }): Promise<InscricaoPush>;
  };
}

export interface Ambiente {
  /** Lido a cada uso: o navegador pode mudar entre uma chamada e outra. */
  suporte(): { ios: boolean; standalone: boolean; serviceWorker: boolean; push: boolean; notificacao: boolean };
  permissao(): NotificationPermission;
  pedirPermissao(): Promise<NotificationPermission>;
  registro(): Promise<RegistroPush>;
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean }>;
  chaveVapid: string | undefined;
  /** Tempo máximo (ms) do registro do service worker na detecção. */
  limiteRegistroMs?: number;
}

export function chaveParaBytes(base64: string): Uint8Array<ArrayBuffer> {
  const preenchida = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(preenchida);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Precedência: sem suporte → iOS sem instalar → bloqueado → inscrição local (ativo/inativo). */
export async function detectarEstado(amb: Ambiente): Promise<EstadoAvisos> {
  const s = amb.suporte();
  if (s.ios && !s.standalone) return "ios-instalar";
  if (!s.serviceWorker || !s.push || !s.notificacao) return "sem-suporte";
  if (amb.permissao() === "denied") return "bloqueado";
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const limite = new Promise<never>((_, rejeitar) => {
      timer = setTimeout(() => rejeitar(new Error("tempo esgotado")), amb.limiteRegistroMs ?? 5000);
    });
    const inscricao = await Promise.race([amb.registro().then((r) => r.pushManager.getSubscription()), limite]);
    return inscricao ? "ativo" : "inativo";
  } catch {
    return "inativo";
  } finally {
    clearTimeout(timer);
  }
}

export interface InstantaneoAvisos {
  estado: EstadoAvisos;
  enviando: boolean;
  /** Erro da última ativação/desativação (um só lugar por tela). */
  erro: string;
  /** Texto do estado aberto pelo toque na chave (bloqueado, iOS, sem suporte). */
  textoAberto: boolean;
}

export const INSTANTANEO_INICIAL: InstantaneoAvisos = { estado: "carregando", enviando: false, erro: "", textoAberto: false };

export interface LojaAvisos {
  obter(): InstantaneoAvisos;
  assinar(ouvinte: () => void): () => void;
  detectar(): Promise<void>;
  ativar(): Promise<void>;
  desativar(): Promise<void>;
  /** Toque na chave: liga, desliga ou abre/fecha o texto do estado. */
  alternar(): Promise<void>;
  /** Troca de rota: some com o erro e com o texto do estado. */
  limpar(): void;
}

export function criarLojaAvisos(amb: Ambiente): LojaAvisos {
  let atual = INSTANTANEO_INICIAL;
  const ouvintes = new Set<() => void>();
  let deteccao = 0;

  const mudar = (parcial: Partial<InstantaneoAvisos>) => {
    const novo = { ...atual, ...parcial };
    if (novo.estado === atual.estado && novo.enviando === atual.enviando && novo.erro === atual.erro && novo.textoAberto === atual.textoAberto) return;
    atual = novo;
    ouvintes.forEach((o) => o());
  };

  const iniciarEnvio = () => {
    deteccao++; // uma detecção em andamento já não vale
    mudar({ enviando: true, erro: "", textoAberto: false });
  };

  const enviar = async (metodo: "POST" | "DELETE", corpo: unknown) => {
    try {
      const resp = await amb.fetch("/api/push/inscricao", {
        method: metodo,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      return resp.ok;
    } catch {
      return false;
    }
  };

  async function detectar() {
    if (atual.enviando) return;
    const minha = ++deteccao;
    const estado = await detectarEstado(amb);
    if (atual.enviando || minha !== deteccao) return;
    // O texto aberto só vale para o estado em que a pessoa tocou.
    mudar({ estado, textoAberto: estado === atual.estado && atual.textoAberto });
  }

  async function ativar() {
    if (atual.enviando) return;
    iniciarEnvio();
    const chave = amb.chaveVapid;
    if (!chave) return mudar({ enviando: false, erro: ERRO_NAO_CONFIGURADO });
    // Sem `await` antes desta chamada: o iPhone exige o gesto do toque.
    let pedido: Promise<NotificationPermission>;
    try {
      pedido = amb.pedirPermissao();
    } catch {
      return mudar({ enviando: false, estado: "inativo", erro: ERRO_ATIVAR });
    }
    let permissao: NotificationPermission;
    try {
      permissao = await pedido;
    } catch {
      return mudar({ enviando: false, estado: "inativo", erro: ERRO_ATIVAR });
    }
    if (permissao === "denied") return mudar({ enviando: false, estado: "bloqueado" });
    if (permissao !== "granted") return mudar({ enviando: false, estado: "inativo" });

    let inscricao: InscricaoPush;
    try {
      const registro = await amb.registro();
      inscricao = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: chaveParaBytes(chave),
      });
    } catch {
      return mudar({ enviando: false, estado: "inativo", erro: ERRO_ATIVAR });
    }
    if (!(await enviar("POST", inscricao.toJSON()))) {
      try {
        await inscricao.unsubscribe();
      } catch {
        // mantém o erro do POST
      }
      return mudar({ enviando: false, estado: "inativo", erro: ERRO_SALVAR });
    }
    mudar({ enviando: false, estado: "ativo" });
  }

  async function desativar() {
    if (atual.enviando) return;
    iniciarEnvio();
    let inscricao: InscricaoPush | null;
    try {
      inscricao = await (await amb.registro()).pushManager.getSubscription();
    } catch {
      return mudar({ enviando: false, erro: ERRO_DESATIVAR });
    }
    if (!inscricao) return mudar({ enviando: false, estado: "inativo" });
    if (!(await enviar("DELETE", { endpoint: inscricao.endpoint }))) {
      return mudar({ enviando: false, erro: ERRO_DESATIVAR });
    }
    try {
      if (!(await inscricao.unsubscribe())) throw new Error("unsubscribe recusado");
    } catch {
      return mudar({ enviando: false, estado: "inativo", erro: ERRO_DESATIVAR });
    }
    mudar({ enviando: false, estado: "inativo" });
  }

  async function alternar() {
    if (atual.enviando) return;
    if (atual.estado === "ativo") return desativar();
    if (atual.estado === "inativo") return ativar();
    if (atual.estado === "carregando") return;
    mudar({ textoAberto: !atual.textoAberto, erro: "" });
  }

  return {
    obter: () => atual,
    assinar(ouvinte) {
      ouvintes.add(ouvinte);
      return () => void ouvintes.delete(ouvinte);
    },
    detectar,
    ativar,
    desativar,
    alternar,
    limpar: () => mudar({ erro: "", textoAberto: false }),
  };
}
