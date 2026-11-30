import { NOME, PROVEDORES, validarLink, type Servico } from "./links";

export class ErroRepertorio extends Error {}

export interface DadosMusica {
  titulo: string;
  artista?: string;
  tom?: string;
  /** Um link por provedor, no máximo `MAX_LINKS`. `provedor` vem do formulário, por isso é validado em `limpar`. */
  links?: { provedor: string; url: string }[];
  observacao?: string;
  /** Música da biblioteca de origem (só na inclusão no culto). */
  musicaId?: number;
  /** Sem `musicaId`: cria a música na biblioteca, ou liga à existente. Ausente = não. */
  salvarNaBiblioteca?: boolean;
}

export type LinkMusica = { provedor: Servico; url: string };

const MAX_LINKS = PROVEDORES.length;

/** Forma de comparação da busca: sem acento e em minúsculas. */
export const semAcento = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Valida e corta os campos de uma música (do culto ou da biblioteca). */
export function limpar(d: DadosMusica) {
  const titulo = d.titulo.trim();
  if (!titulo) throw new ErroRepertorio("Informe o título da música");
  const corte = (v: string | undefined, limite: number) => v?.trim().slice(0, limite).trim() || null;
  const preenchidos = (d.links ?? []).filter((l) => l.url.trim());
  if (preenchidos.some((l) => !PROVEDORES.includes(l.provedor as Servico))) throw new ErroRepertorio("Links inválidos");
  const vistos = new Set<string>();
  for (const l of preenchidos) {
    if (vistos.has(l.provedor)) throw new ErroRepertorio(`Só um link do ${NOME[l.provedor as Servico]} por música`);
    vistos.add(l.provedor);
  }
  if (preenchidos.length > MAX_LINKS) throw new ErroRepertorio(`No máximo ${MAX_LINKS} links por música`);
  const links: LinkMusica[] = preenchidos.map((l) => {
    const r = validarLink(l.provedor as Servico, l.url);
    if (!r.ok) throw new ErroRepertorio(r.erro);
    return { provedor: l.provedor as Servico, url: r.url as string };
  });
  return {
    item: {
      titulo: titulo.slice(0, 200).trim(),
      artista: corte(d.artista, 200),
      tom: corte(d.tom, 10),
      observacao: corte(d.observacao, 500),
    },
    links,
  };
}
