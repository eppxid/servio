import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import { linkDeezerPorIsrc } from "@/lib/repertorio/busca";

export const dynamic = "force-dynamic";

const ISRC = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/;

export async function GET(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Não autenticado" }, { status: 401 });
  const isrc = new URL(req.url).searchParams.get("isrc") ?? "";
  if (!ISRC.test(isrc)) return NextResponse.json({ erro: "ISRC inválido" }, { status: 400 });
  return NextResponse.json({ url: await linkDeezerPorIsrc(isrc) });
}
