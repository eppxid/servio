import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { aprovarEntrada, criarMinisterioComConvite, darFuncoes, tornarLider } from "./ajuda-equipe";

// Roda depois de fluxo-principal.spec.ts (ordem alfabética), que cria a igreja e o admin `admin@e2e.local`.
const SENHA = "senha-e2e-12345";
const URL_BANCO = `postgres://postgres:postgres@127.0.0.1:${process.env.PG_LOCAL_PORT}/postgres`;

async function entrarPorConvite(browser: Browser, link: string, nome: string, email: string): Promise<Page> {
  const pagina = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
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

/** Escala o membro na única função do ministério, direto no banco (o foco aqui é o relatório). */
async function escalar(eventoId: number, ministerioId: number, email: string) {
  // O PGlite atende uma conexão por vez e o app mantém a dele por instantes: tenta de novo se a nossa cair.
  await expect(async () => {
    const sql = postgres(URL_BANCO, { max: 1 });
    try {
      await sql.begin(async (tx) => {
        const [esc] = await tx`insert into escalas (igreja_id, evento_id, ministerio_id)
          select igreja_id, id, ${ministerioId} from eventos where id = ${eventoId}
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

test("líder abre o relatório pelo Escalar, troca o mês e não vê ministério que não lidera", async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  await admin.goto("/entrar");
  await admin.getByLabel("E-mail").fill("admin@e2e.local");
  await admin.getByLabel("Senha", { exact: true }).fill(SENHA);
  await admin.getByRole("button", { name: "Entrar" }).click();
  await expect(admin).not.toHaveURL(/\/entrar/);

  // 1. Ministério do líder e um segundo, que ele não lidera.
  const meu = await criarMinisterioComConvite(admin, "Relatorio Louvor", "Baixo Rel");
  const alheio = await criarMinisterioComConvite(admin, "Relatorio Alheio", "Mesa Rel");
  const lider = await entrarPorConvite(browser, meu.link, "Lider Relatorio", "lider.rel@e2e.local");
  await aprovarEntrada(admin, meu.id, "Lider Relatorio");
  await tornarLider(admin, "Relatorio Louvor", "Lider Relatorio");
  await entrarPorConvite(browser, meu.link, "Musico Relatorio", "musico.rel@e2e.local");
  await aprovarEntrada(admin, meu.id, "Musico Relatorio");
  await darFuncoes(admin, "Musico Relatorio", ["Baixo Rel"]);
  await entrarPorConvite(browser, alheio.link, "Segredo Relatorio", "segredo.rel@e2e.local");
  await aprovarEntrada(admin, alheio.id, "Segredo Relatorio");

  // 2. Um culto daqui a 20 dias, com uma pessoa em cada ministério.
  const data = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + 20 * 86_400_000));
  const mes = data.slice(0, 7);
  await admin.goto("/eventos/novo");
  await admin.getByLabel("Título").fill("Culto Relatorio E2E");
  await admin.getByLabel("Data (do primeiro culto)").fill(data);
  await admin.getByLabel("Início").fill("19:00");
  await admin.getByRole("button", { name: "Salvar" }).click();
  await expect(admin).toHaveURL(/\/lider\/cultos/);
  await lider.goto(`/lider/escalar?mes=${mes}&ministerio=${meu.id}`);
  const href = await lider.getByRole("link", { name: /Culto Relatorio E2E/ }).getAttribute("href");
  const eventoId = Number(new URL(href!, "http://x").pathname.split("/").pop());
  await escalar(eventoId, meu.id, "musico.rel@e2e.local");
  await escalar(eventoId, alheio.id, "segredo.rel@e2e.local");

  // 3. Escalar → Relatório: o culto com a pessoa e a contagem 1 na função.
  await lider.reload();
  await lider.locator(".tela").getByRole("link", { name: "Relatório", exact: true }).click();
  await expect(lider).toHaveURL(new RegExp(`/lider/relatorio\\?mes=${mes}&ministerio=${meu.id}$`));
  const culto = lider.getByRole("article").filter({ hasText: "Culto Relatorio E2E" });
  await expect(culto.getByText("Baixo Rel: Musico Relatorio")).toBeVisible();
  await expect(culto.getByText("rascunho")).toBeVisible();
  const tabela = lider.getByRole("table");
  await expect(tabela.getByRole("columnheader")).toHaveText(["Pessoa", "Baixo Rel", "Total"]);
  await expect(tabela.getByRole("row", { name: /Musico Relatorio/ }).getByRole("cell")).toHaveText(["1", "1"]);

  // 4. ← → troca o mês.
  await lider.getByRole("link", { name: "Próximo mês" }).click();
  await expect(lider).not.toHaveURL(new RegExp(`mes=${mes}`));
  await expect(culto).toHaveCount(0);
  await lider.getByRole("link", { name: "Mês anterior" }).click();
  await expect(culto).toBeVisible();

  // 5. Ministério alheio na URL cai no primeiro do líder, mesmo pedindo todos.
  await lider.goto(`/lider/relatorio?mes=${mes}&ministerio=${alheio.id}&todos=1`);
  await expect(culto.getByText("Baixo Rel: Musico Relatorio")).toBeVisible();
  await expect(lider.getByText("Segredo Relatorio")).toHaveCount(0);
  await expect(lider.getByText("Mesa Rel")).toHaveCount(0);
});
