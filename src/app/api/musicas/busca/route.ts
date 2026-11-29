import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import { buscarMusicas } from "@/lib/repertorio/busca";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Não autenticado" }, { status: 401 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return NextResponse.json({ sugestoes: await buscarMusicas(q) });
}
