import { cookies } from "next/headers";

/** Token do link recém-gerado: vai num cookie curto para não ficar na URL (histórico, logs, Referer). */
export const COOKIE_LINK_NOVO = "servio_link_novo";
export const CAMINHO_LINK_NOVO = "/lider/equipe";

/** Só grava em Server Action ou Route Handler. Um 2º link dentro do prazo sobrescreve o 1º. */
export async function gravarLinkNovo(token: string) {
  (await cookies()).set(COOKIE_LINK_NOVO, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60,
    path: CAMINHO_LINK_NOVO,
  });
}

export async function lerLinkNovo(): Promise<string | null> {
  const valor = (await cookies()).get(COOKIE_LINK_NOVO)?.value ?? "";
  return /^[0-9a-f]{64}$/.test(valor) ? valor : null;
}
