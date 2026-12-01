import { NextResponse } from "next/server";
import { db } from "@/db";
import { usuarioAtual } from "@/lib/auth";
import { temPapel } from "@/lib/auth-core";
import { buscarMusicas } from "@/lib/repertorio/busca";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const usuario = await usuarioAtual();
  if (!usuario) return NextResponse.json({ erro: "Não autenticado" }, { status: 401 });
  if (!(await temPapel(db(), usuario, "lider"))) return NextResponse.json({ erro: "Só líderes" }, { status: 403 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return NextResponse.json({ sugestoes: [] });
  return NextResponse.json({ sugestoes: await buscarMusicas(q) });
}
