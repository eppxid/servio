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
import { FUSO, dataLocal } from "@/lib/recorrencia";
import { preenchimentoDoMes } from "@/lib/vagas/nucleo";
import { CalendarioCultos, type CultoDoMes } from "./CalendarioCultos";

export const dynamic = "force-dynamic";

export default async function Cultos({ searchParams }: { searchParams: Promise<{ mes?: string; todos?: string | string[] }> }) {
  const usuario = await exigirUsuario();
  const admin = usuario.papelGlobal === "admin";
  const { mes: pedido, todos: pedidoTodos } = await searchParams;
  const todos = querTodos(pedidoTodos, usuario);
  const mes = pedido && /^\d{4}-(0[1-9]|1[0-2])$/.test(pedido) ? pedido : hojeIso().slice(0, 7);
  const banco = db() as unknown as AnyDb;
  const [eventos, { lideraAlgo }] = await Promise.all([
    preenchimentoDoMes(banco, usuario, mes, todos),
    ministeriosDaEscala(banco, usuario, todos),
  ]);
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
