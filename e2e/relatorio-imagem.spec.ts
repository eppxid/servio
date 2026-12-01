import { expect, test, type Browser, type Page } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import postgres from "postgres";
import { aprovarEntrada, criarMinisterioComConvite, darFuncoes, tornarLider } from "./ajuda-equipe";

// Roda depois de fluxo-principal.spec.ts (ordem alfabética), que cria a igreja e o admin `admin@e2e.local`.
const SENHA = "senha-e2e-12345";
const URL_BANCO = `postgres://postgres:postgres@127.0.0.1:${process.env.PG_LOCAL_PORT}/postgres`;
const CELULAR = { viewport: { width: 390, height: 844 } };

async function entrarPorConvite(browser: Browser, link: string, nome: string, email: string): Promise<Page> {
  const pagina = await (await browser.newContext(CELULAR)).newPage();
  await pagina.goto(link);
  await pagina.getByLabel("Nome", { exact: true }).fill(nome);
  await pagina.getByLabel("E-mail").fill(email);
  await pagina.getByLabel("Senha", { exact: true }).fill(SENHA);
  await pagina.getByRole("checkbox").check();
  await pagina.getByRole("button", { name: "Criar conta e pedir para entrar" }).click();
  await expect(pagina.getByRole("heading", { name: "Escolha onde quer servir" })).toBeVisible();
  await pagina.getByRole("button", { name: "Enviar pedido" }).click();
  await expect(pagina.getByRole("heading", { name: "Pedido enviado" })).toBeVisible();
  return pagina;
}

/** Escala o membro na função do ministério, direto no banco, em rascunho ou publicada. */
async function escalar(eventoId: number, ministerioId: number, email: string, status: "rascunho" | "publicada") {
  // O PGlite atende uma conexão por vez e o app mantém a dele por instantes: tenta de novo se a nossa cair.
  await expect(async () => {
    const sql = postgres(URL_BANCO, { max: 1 });
    try {
      await sql.begin(async (tx) => {
        const [esc] = await tx`insert into escalas (igreja_id, evento_id, ministerio_id, status)
          select igreja_id, id, ${ministerioId}, ${status} from eventos where id = ${eventoId}
          on conflict do nothing returning id, igreja_id`;
        if (!esc) return;
        await tx`insert into escala_itens (igreja_id, escala_id, funcao_id, usuario_id)
          select ${esc.igreja_id}, ${esc.id}, f.id, u.id from funcoes f, usuarios u
          where f.ministerio_id = ${ministerioId} and u.email = ${email}`;
      });
    } finally {
      await sql.end({ timeout: 1 }).catch(() => {});
    }
  }).toPass({ timeout: 20_000 });
}

test("líder compartilha a escala publicada do mês como imagem e como texto", async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  await admin.goto("/entrar");
  await admin.getByLabel("E-mail").fill("admin@e2e.local");
  await admin.getByLabel("Senha", { exact: true }).fill(SENHA);
  await admin.getByRole("button", { name: "Entrar" }).click();
  await expect(admin).not.toHaveURL(/\/entrar/);

  // 1. Dois ministérios, cada um com o seu líder.
  const meu = await criarMinisterioComConvite(admin, "Imagem Louvor", "Violão Img");
  const outro = await criarMinisterioComConvite(admin, "Imagem Outro", "Mesa Img");
  const lider = await entrarPorConvite(browser, meu.link, "Lider Imagem", "lider.img@e2e.local");
  await aprovarEntrada(admin, meu.id, "Lider Imagem");
  await tornarLider(admin, "Imagem Louvor", "Lider Imagem");
  await entrarPorConvite(browser, meu.link, "João Conceição", "joao.img@e2e.local");
  await aprovarEntrada(admin, meu.id, "João Conceição");
  await darFuncoes(admin, "João Conceição", ["Violão Img"]);
  const liderAlheio = await entrarPorConvite(browser, outro.link, "Lider Alheio Imagem", "alheio.img@e2e.local");
  await aprovarEntrada(admin, outro.id, "Lider Alheio Imagem");
  await tornarLider(admin, "Imagem Outro", "Lider Alheio Imagem");

  // 2. Dois cultos no mesmo mês, a partir do mês que vem: um publicado e um em rascunho.
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const [ano, m] = hoje.split("-").map(Number);
  const mes = new Date(Date.UTC(ano, m, 1)).toISOString().slice(0, 7);
  for (const [titulo, dia, status] of [
    ["Celebração Publicada", "10", "publicada"],
    ["Ensaio Rascunho", "17", "rascunho"],
  ] as const) {
    await admin.goto("/eventos/novo");
    await admin.getByLabel("Título").fill(titulo);
    await admin.getByLabel("Data (do primeiro culto)").fill(`${mes}-${dia}`);
    await admin.getByLabel("Início").fill("19:00");
    await admin.getByRole("button", { name: "Salvar" }).click();
    await expect(admin).toHaveURL(/\/lider\/cultos/);
    await lider.goto(`/lider/escalar?mes=${mes}&ministerio=${meu.id}`);
    const href = await lider.getByRole("link", { name: new RegExp(titulo) }).getAttribute("href");
    const eventoId = Number(new URL(href!, "http://x").pathname.split("/").pop());
    await escalar(eventoId, meu.id, "joao.img@e2e.local", status);
  }

  // 3. A rota devolve o PNG sem cache; o corpo fica gravado para a conferência visual.
  const rota = `/lider/relatorio/imagem?mes=${mes}&ministerio=${meu.id}`;
  const imagem = await lider.request.get(rota);
  expect(imagem.status()).toBe(200);
  expect(imagem.headers()["content-type"]).toBe("image/png");
  expect(imagem.headers()["cache-control"]).toContain("no-store");
  expect(imagem.headers()["cache-control"]).not.toContain("public");
  const corpo = await imagem.body();
  expect(corpo.length).toBeGreaterThan(1024);
  expect(corpo.subarray(1, 4).toString()).toBe("PNG");
  // Altura do PNG: 220 de título + 1 culto (o rascunho fica fora) com 1 função.
  expect([corpo.readUInt32BE(16), corpo.readUInt32BE(20)]).toEqual([1080, 220 + 70 + 48]);
  await writeFile("docs/prints/relatorio-imagem.png", corpo);

  // 4. Sem sessão, parâmetro ruim e ministério alheio.
  const anonimo = await browser.newContext();
  expect((await anonimo.request.get(rota, { maxRedirects: 0 })).status()).toBe(401);
  for (const ruim of [`mes=xx&ministerio=${meu.id}`, `mes=${mes}`, `mes=${mes}&ministerio=abc`]) {
    expect((await lider.request.get(`/lider/relatorio/imagem?${ruim}`)).status(), ruim).toBe(400);
  }
  expect((await liderAlheio.request.get(rota)).status()).toBe(403);

  // 5. Copiar texto: só o culto publicado vai para a área de transferência.
  await lider.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await lider.goto(`/lider/relatorio?mes=${mes}&ministerio=${meu.id}`);
  await lider.getByRole("button", { name: "Copiar texto" }).click();
  await expect(lider.getByRole("status").filter({ hasText: "Copiado" })).toBeVisible();
  const copiado = await lider.evaluate(() => navigator.clipboard.readText());
  expect(copiado).toContain("*Escala Imagem Louvor — ");
  expect(copiado).toContain("· Celebração Publicada*");
  expect(copiado).toContain("• Violão Img: João Conceição");
  expect(copiado).not.toContain("Ensaio Rascunho");
  await expect(lider.getByRole("link", { name: "WhatsApp", exact: true })).toHaveAttribute(
    "href",
    `https://wa.me/?text=${encodeURIComponent(copiado.replaceAll("\r\n", "\n"))}`,
  );

  // 6. Sem navigator.canShare (computador), o PNG é baixado.
  await lider.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "canShare", { value: undefined, configurable: true });
  });
  await lider.reload();
  const baixando = lider.waitForEvent("download");
  await lider.getByRole("button", { name: "Compartilhar imagem" }).click();
  expect((await baixando).suggestedFilename()).toBe(`escala-${meu.id}-${mes}.png`);
  await expect(lider.getByText("Não foi possível gerar a imagem")).toHaveCount(0);

  // 7. Compartilhamento recusado pelo navegador (toque vencido no iPhone): baixa em vez de mostrar erro.
  await lider.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(Navigator.prototype, "share", {
      value: () => Promise.reject(new DOMException("sem toque", "NotAllowedError")),
      configurable: true,
    });
  });
  await lider.reload();
  const reserva = lider.waitForEvent("download");
  await lider.getByRole("button", { name: "Compartilhar imagem" }).click();
  expect((await reserva).suggestedFilename()).toBe(`escala-${meu.id}-${mes}.png`);
  await expect(lider.getByText("Não foi possível gerar a imagem")).toHaveCount(0);

  // 8. Mês sem escala publicada: sem botões, com aviso.
  await lider.getByRole("link", { name: "Próximo mês" }).click();
  await expect(lider.getByText("Publique a escala do mês para compartilhar.")).toBeVisible();
  await expect(lider.getByRole("button", { name: "Compartilhar imagem" })).toHaveCount(0);
  await expect(lider.getByRole("button", { name: "Copiar texto" })).toHaveCount(0);
});
