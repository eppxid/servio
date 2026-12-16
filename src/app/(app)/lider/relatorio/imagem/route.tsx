import { and, eq } from "drizzle-orm";
import { ImageResponse } from "next/og";
import type { CSSProperties } from "react";
import { db } from "@/db";
import * as t from "@/db/schema";
import { usuarioAtual } from "@/lib/auth";
import type { AnyDb } from "@/lib/auth-core";
import { ErroAcesso, precisaDefinirAcesso } from "@/lib/ministerios/nucleo";
import { idSeguro } from "@/lib/ministerios/sessao";
import { escalaDoMes, type LinhaEscala } from "@/lib/relatorio/escala-do-mes";
import { mesPorExtenso, mesValido } from "../mes";
import { alturaDoCulto, MEDIDAS, montarImagem } from "./montagem";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AZUL = "#2563eb";
const TEXTO = "#111827";
const APAGADO = "#4b5563";
/** Cor e palavra juntas: a cor sozinha não basta para quem não distingue verde de vermelho. */
const SITUACAO: Record<LinhaEscala["situacao"], { palavra: string; cor: string }> = {
  confirmado: { palavra: "confirmado", cor: "#15803d" },
  aguardando: { palavra: "aguardando", cor: "#b45309" },
  aberta: { palavra: "vaga aberta", cor: "#b91c1c" },
};

/** Uma linha só, cortada com reticências quando não cabe. */
const linha = (altura: number, tamanho: number, cor: string = TEXTO): CSSProperties => ({
  display: "block",
  width: "100%",
  height: altura,
  lineHeight: `${altura}px`,
  fontSize: tamanho,
  color: cor,
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
  flexShrink: 0,
});

const recusar = (status: number, mensagem: string) => new Response(mensagem, { status });

/** Escala do mês do ministério em PNG (situação de cada pessoa, vagas abertas e cultos sem escala), para o líder compartilhar no grupo. Só nomes, sem foto (LGPD). */
export async function GET(pedido: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return recusar(401, "Entre para continuar");
  if (precisaDefinirAcesso(usuario)) return recusar(403, "Acesso negado");
  const parametros = new URL(pedido.url).searchParams;
  const mes = parametros.get("mes") ?? "";
  const ministerio = parametros.get("ministerio") ?? "";
  const ministerioId = /^\d+$/.test(ministerio) ? idSeguro(ministerio) : 0;
  if (!mesValido(mes) || !ministerioId) return recusar(400, "Parâmetros inválidos");

  const banco = db() as unknown as AnyDb;
  let relatorio;
  try {
    relatorio = await escalaDoMes(banco, usuario, ministerioId, mes);
  } catch (erro) {
    if (erro instanceof ErroAcesso) return recusar(403, "Acesso negado");
    throw erro;
  }
  const [dados] = await banco
    .select({ nome: t.ministerios.nome })
    .from(t.ministerios)
    .where(and(eq(t.ministerios.id, ministerioId), eq(t.ministerios.igrejaId, usuario.igrejaId)));
  if (!dados) return recusar(403, "Acesso negado");

  const { cultos, restantes, altura } = montarImagem(relatorio.cultos);
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "0 64px", background: "#ffffff" }}>
        <div style={{ display: "flex", flexDirection: "column", height: MEDIDAS.titulo, paddingTop: 48, flexShrink: 0 }}>
          <div style={{ width: 96, height: 10, borderRadius: 5, marginBottom: 18, background: AZUL, flexShrink: 0 }} />
          <div style={linha(76, 60)}>{`Escala ${dados.nome}`}</div>
          <div style={linha(48, 36, APAGADO)}>{mesPorExtenso(mes)}</div>
        </div>
        {cultos.map((c) => (
          <div key={c.eventoId} style={{ display: "flex", flexDirection: "column", height: alturaDoCulto(c), flexShrink: 0 }}>
            <div style={{ ...linha(54, 36, AZUL), borderTop: "2px solid #e5e7eb" }}>
              {`${c.data.slice(8, 10)}/${c.data.slice(5, 7)} · ${c.titulo}`}
            </div>
            {c.situacao !== "publicada" && (
              <div style={linha(MEDIDAS.funcao, 30, APAGADO)}>{c.situacao === "montagem" ? "Escala em montagem" : "Sem escala"}</div>
            )}
            {c.linhas.map((l, n) => {
              const { palavra, cor } = SITUACAO[l.situacao];
              return (
                <div key={`${l.funcaoId}-${l.usuarioId ?? "v"}-${n}`} style={{ display: "flex", height: MEDIDAS.funcao, flexShrink: 0 }}>
                  <div style={{ ...linha(MEDIDAS.funcao, 30), display: "block", flex: 1, width: "auto", minWidth: 0 }}>
                    {l.nome === null ? l.funcao : `${l.funcao}: ${l.nome}`}
                  </div>
                  <div style={{ ...linha(MEDIDAS.funcao, 30, cor), width: "auto", paddingLeft: 24, fontWeight: 700 }}>{palavra}</div>
                </div>
              );
            })}
          </div>
        ))}
        {cultos.length === 0 && <div style={linha(MEDIDAS.culto, 32, APAGADO)}>Nenhum culto neste mês.</div>}
        {restantes > 0 && (
          <div style={linha(MEDIDAS.culto, 32, APAGADO)}>{`+${restantes} ${restantes === 1 ? "culto" : "cultos"} no app`}</div>
        )}
      </div>
    ),
    { width: MEDIDAS.largura, height: altura, headers: { "Cache-Control": "private, no-store" } },
  );
}
