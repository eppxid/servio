import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { Cabecalho } from "@/components/Cabecalho";
import { MensagemAvisos } from "@/components/MensagemAvisos";
import { AcaoPrincipal } from "@/components/app/AcaoPrincipal";
import { hojeIso } from "@/components/app/calendario-grade";
import { db } from "@/db";
import { exigirUsuario } from "@/lib/auth";
import type { AnyDb } from "@/lib/auth-core";
import { ministeriosDaEscala, querTodos } from "@/lib/escala/nucleo";
import { linkWhatsApp, textoEscalaDoMes } from "@/lib/escala/texto";
import { precisaDefinirAcesso } from "@/lib/ministerios/nucleo";
import { FUSO, dataLocal } from "@/lib/recorrencia";
import { escalaDoMes } from "@/lib/relatorio/escala-do-mes";
import { preenchimentoDoMes } from "@/lib/vagas/nucleo";
import { Compartilhar } from "../relatorio/Compartilhar";
import { mesPorExtenso } from "../relatorio/mes";
import { CalendarioCultos, type CultoDoMes } from "./CalendarioCultos";

export const dynamic = "force-dynamic";

export default async function Cultos({ searchParams }: { searchParams: Promise<{ mes?: string; todos?: string | string[] }> }) {
  const usuario = await exigirUsuario();
  const admin = usuario.papelGlobal === "admin";
  const { mes: pedido, todos: pedidoTodos } = await searchParams;
  const todos = querTodos(pedidoTodos, usuario);
  const mes = pedido && /^\d{4}-(0[1-9]|1[0-2])$/.test(pedido) ? pedido : hojeIso().slice(0, 7);
  const banco = db() as unknown as AnyDb;
  const [eventos, { lideraAlgo, ministerios }] = await Promise.all([
    preenchimentoDoMes(banco, usuario, mes, todos),
    ministeriosDaEscala(banco, usuario, todos),
  ]);
  const compartilhaveis = precisaDefinirAcesso(usuario)
    ? []
    : (
        await Promise.all(
          ministerios.map(async (m) => {
            const { cultos: doMes } = await escalaDoMes(banco, usuario, m.id, mes);
            return { ministerio: m, texto: textoEscalaDoMes(m.nome, mesPorExtenso(mes), doMes), temCultos: doMes.length > 0 };
          }),
        )
      ).filter((c) => c.temCultos);
  const cultos: CultoDoMes[] = eventos.map((e) => ({
    eventoId: e.eventoId,
    titulo: e.titulo,
    data: dataLocal(e.inicio),
    hora: formatInTimeZone(e.inicio, FUSO, "HH:mm"),
    ministerios: e.ministerios.map((m) => ({
      id: m.ministerioId,
      nome: m.nome,
      preenchidas: m.preenchidas,
      total: m.total,
      status: m.status,
    })),
  }));
  return (
    <div className="tela">
      <Cabecalho eyebrow="Modo líder" titulo="Cultos">
        {admin && lideraAlgo && (
          <Link href={todos ? `/lider/cultos?mes=${mes}` : `/lider/cultos?mes=${mes}&todos=1`} className="tbtn tbtn--soft">
            {todos ? "Só os meus" : "Ver todos os ministérios"}
          </Link>
        )}
        <Link href="/lider/tipos" className="tbtn tbtn--soft" data-tour="cultos-tipos">
          Tipos de culto
        </Link>
      </Cabecalho>
      <MensagemAvisos />
      {compartilhaveis.length > 0 && (
        <details className="card">
          <summary>Compartilhar escala do mês</summary>
          {compartilhaveis.map(({ ministerio, texto, temCultos }) => (
            <div key={ministerio.id}>
              <b>{ministerio.nome}</b>
              <Compartilhar
                key={`${ministerio.id}-${mes}`}
                texto={texto}
                hrefWhatsApp={linkWhatsApp(texto)}
                mes={mes}
                ministerioId={ministerio.id}
                ministerioNome={ministerio.nome}
                temCultos={temCultos}
                rotulo={ministerio.nome}
              />
            </div>
          ))}
        </details>
      )}
      <CalendarioCultos mes={mes} cultos={cultos} todos={todos}>
        {admin && (
          <AcaoPrincipal href="/eventos/novo" icone="adicionar" tour="cultos-novo">
            Novo culto
          </AcaoPrincipal>
        )}
      </CalendarioCultos>
    </div>
  );
}
