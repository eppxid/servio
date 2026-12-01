import { NextResponse } from "next/server";
import { db } from "@/db";
import { usuarioAtual } from "@/lib/auth";
import { temPapel } from "@/lib/auth-core";
import { linkDeezerPorIsrc } from "@/lib/repertorio/busca";

export const dynamic = "force-dynamic";

const ISRC = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/;

export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return NextResponse.json({ erro: "Não autenticado" }, { status: 401 });
  if (!(await temPapel(db(), usuario, "lider"))) return NextResponse.json({ erro: "Só líderes" }, { status: 403 });
  const isrc = new URL(req.url).searchParams.get("isrc") ?? "";
  if (!ISRC.test(isrc)) return NextResponse.json({ erro: "ISRC inválido" }, { status: 400 });
  return NextResponse.json({ url: await linkDeezerPorIsrc(isrc) });
}
