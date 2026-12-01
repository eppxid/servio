import { cookies } from "next/headers";
import { CAMINHO_LINK_NOVO, COOKIE_LINK_NOVO } from "../link-novo";

/** A tela já mostrou o link: apaga o cookie para recarregar não mostrar de novo. */
export async function DELETE() {
  (await cookies()).delete({ name: COOKIE_LINK_NOVO, path: CAMINHO_LINK_NOVO });
  return new Response(null, { status: 204 });
}
