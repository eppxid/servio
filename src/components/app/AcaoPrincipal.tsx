import Link from "next/link";
import { IconeApp, type NomeIcone } from "./icones";

/**
 * Ação principal da tela: botão grande fixo acima das abas no celular (alcance do polegar),
 * no fluxo normal no desktop. Com `href` vira link; sem ele, botão (`type="submit"` dentro de form).
 */
export function AcaoPrincipal({
  href,
  icone,
  tour,
  children,
  ...botao
}: { href?: string; icone?: NomeIcone; tour?: string; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const conteudo = (
    <>
      {icone && <IconeApp nome={icone} />}
      {children}
    </>
  );
  return (
    <>
      <div className="cta-espaco" aria-hidden="true" />
      {href ? (
        <Link href={href} className="cta" data-tour={tour}>
          {conteudo}
        </Link>
      ) : (
        <button type="button" {...botao} className="cta" data-tour={tour}>
          {conteudo}
        </button>
      )}
    </>
  );
}
