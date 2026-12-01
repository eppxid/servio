import { and, eq } from "drizzle-orm";
import { ImageResponse } from "next/og";
import type { CSSProperties } from "react";
import { db } from "@/db";
import * as t from "@/db/schema";
import { usuarioAtual } from "@/lib/auth";
import type { AnyDb } from "@/lib/auth-core";
import { ErroAcesso, precisaDefinirAcesso } from "@/lib/ministerios/nucleo";
import { idSeguro } from "@/lib/ministerios/sessao";
import { relatorioDoMes } from "@/lib/relatorio/funcoes";
import { mesPorExtenso, mesValido } from "../mes";
import { alturaDoCulto, MEDIDAS, montarImagem } from "./montagem";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AZUL = "#2563eb";
const TEXTO = "#111827";
const APAGADO = "#4b5563";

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

/** Escala publicada do mês do ministério em PNG, para o líder compartilhar no grupo. Só nomes, sem foto (LGPD). */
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
    relatorio = await relatorioDoMes(banco, usuario, ministerioId, mes);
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
            {c.funcoes.map((f) => (
              <div key={f.funcao} style={linha(MEDIDAS.funcao, 30)}>{`${f.funcao}: ${f.pessoas.join(", ")}`}</div>
            ))}
          </div>
        ))}
        {cultos.length === 0 && <div style={linha(MEDIDAS.culto, 32, APAGADO)}>Nenhuma escala publicada neste mês.</div>}
        {restantes > 0 && (
          <div style={linha(MEDIDAS.culto, 32, APAGADO)}>{`+${restantes} ${restantes === 1 ? "culto" : "cultos"} no app`}</div>
        )}
      </div>
    ),
    { width: MEDIDAS.largura, height: altura, headers: { "Cache-Control": "private, no-store" } },
  );
}
