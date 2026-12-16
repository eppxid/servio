import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

// Chave "Avisos" no topo e mensagem das telas iniciais. O Chromium de teste não tem serviço de push:
// `Notification` e a inscrição são simuladas por `addInitScript`. Rode com NEXT_PUBLIC_VAPID_PUBLIC_KEY (pnpm vapid).
const SENHA = "senha-e2e-12345";
const URL_BANCO = `postgres://postgres:postgres@127.0.0.1:${process.env.E2E_PG_PORT ?? "54329"}/postgres?max=1`;

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

let igrejaCriadaAqui = false;

test.afterAll(async () => {
  if (!igrejaCriadaAqui) return;
  await new Promise((r) => setTimeout(r, 2500)); // o PGlite aceita uma conexão: espera o app soltar a dele
  const sql = postgres(URL_BANCO, { max: 1 });
  try {
    await sql`truncate table igrejas restart identity cascade`;
  } finally {
    await sql.end();
  }
});

async function simularPush(p: Page, permissao: NotificationPermission, inscrito: boolean, lento = false) {
  await p.addInitScript(
    ({ permissao, inscrito, lento }) => {
      const guardado = sessionStorage.getItem("mock-sub");
      const estado = { perm: permissao as string, sub: guardado === null ? inscrito : guardado === "1" };
      const salvar = () => sessionStorage.setItem("mock-sub", estado.sub ? "1" : "0");
      const nova = () => ({
        endpoint: "https://push.exemplo.test/aparelho-e2e",
        toJSON: () => ({ endpoint: "https://push.exemplo.test/aparelho-e2e", keys: { p256dh: "chave-p256dh-e2e", auth: "chave-auth-e2e" } }),
        unsubscribe: async () => {
          estado.sub = false;
          salvar();
          return true;
        },
      });
      const reg = {
        pushManager: {
          getSubscription: async () => {
            if (lento) await new Promise<void>((r) => ((window as unknown as { liberarDeteccao: () => void }).liberarDeteccao = r));
            return estado.sub ? nova() : null;
          },
          subscribe: async () => {
            estado.sub = true;
            salvar();
            return nova();
          },
        },
      };
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: { register: async () => reg, ready: Promise.resolve(reg) },
      });
      (window as unknown as { PushManager: unknown }).PushManager = function PushManager() {};
      const Fake = function Notification() {} as unknown as { permission: string; requestPermission: () => Promise<string> };
      Object.defineProperty(Fake, "permission", { get: () => estado.perm });
      Fake.requestPermission = async () => {
        if (estado.perm === "default") estado.perm = "granted";
        return estado.perm;
      };
      (window as unknown as { Notification: unknown }).Notification = Fake;
    },
    { permissao, inscrito, lento },
  );
}

async function entrar(p: Page) {
  await p.goto("/entrar");
  if (/\/primeiro-acesso/.test(p.url())) {
    igrejaCriadaAqui = true;
    await p.getByLabel("Nome da igreja").fill("Igreja Avisos E2E");
    await p.getByLabel("Seu nome").fill("Admin E2E");
    await p.getByLabel("E-mail").fill("admin@e2e.local");
    await p.getByLabel("Senha", { exact: true }).fill(SENHA);
    await p.getByRole("checkbox").check();
    await p.getByRole("button", { name: "Criar" }).click();
    await expect(p).toHaveURL(/\/lider\/configurar/);
  } else {
    await p.getByLabel("E-mail").fill("admin@e2e.local");
    await p.getByLabel("Senha", { exact: true }).fill(SENHA);
    await p.getByRole("button", { name: "Entrar" }).click();
    await expect(p).not.toHaveURL(/\/entrar/);
  }
  await p.goto("/inicio");
  if (!(await p.getByRole("switch", { name: "Modo líder" }).isVisible())) {
    await p.goto("/lider/equipe?aba=ministerios");
    await p.getByLabel("Nome do novo ministério").fill("Avisos E2E");
    await p.getByRole("button", { name: "Criar ministério" }).click();
    await expect(p.locator("summary", { hasText: "Avisos E2E" })).toBeVisible();
    await p.goto("/inicio");
  }
  await expect(p.getByRole("switch", { name: "Modo líder" })).toBeVisible();
}

const chave = (p: Page) => p.getByRole("switch", { name: "Avisos" });
const alertas = (p: Page) => p.getByRole("alert").filter({ hasText: /\S/ }); // ignora o anunciador de rota do Next (vazio)
const mensagem = (p: Page) => p.getByTestId("mensagem-avisos");
const semRolagemHorizontal = (p: Page) =>
  p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const larguraDoFim = (p: Page) => p.locator(".top__end").evaluate((e) => Math.round(e.getBoundingClientRect().width));

test("avisos: chave do topo e mensagem das telas iniciais", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  await simularPush(p, "default", false);
  await entrar(p);

  // 1 + 7. Sem inscrição: mensagem nas 2 telas, chave desligada, sem rolagem e com a chave "Líder" visível.
  for (const rota of ["/inicio", "/lider/cultos"]) {
    await p.goto(rota);
    await expect(mensagem(p)).toContainText("Os avisos estão desativados neste aparelho.");
    await expect(chave(p)).toHaveAttribute("aria-checked", "false");
    await expect(p.getByRole("switch", { name: "Modo líder" })).toBeVisible();
    expect(await semRolagemHorizontal(p)).toBe(true);
  }

  // 2. Ligar pela chave: POST real, a mensagem some sem recarregar.
  await p.goto("/inicio");
  const depois = await larguraDoFim(p);
  const post = p.waitForResponse((r) => r.url().endsWith("/api/push/inscricao") && r.request().method() === "POST");
  await chave(p).click();
  expect((await post).ok()).toBe(true);
  await expect(mensagem(p)).toHaveCount(0);
  await expect(chave(p)).toHaveAttribute("aria-checked", "true");
  expect(await larguraDoFim(p)).toBe(depois);

  // 4. Desligar a chave: a mensagem volta sem recarregar.
  await chave(p).click();
  await expect(mensagem(p)).toBeVisible();
  await expect(chave(p)).toHaveAttribute("aria-checked", "false");

  // 2 (de novo). Ligar pelo botão da mensagem.
  await mensagem(p).getByRole("button", { name: "Ativar avisos" }).click();
  await expect(mensagem(p)).toHaveCount(0);
  await expect(chave(p)).toHaveAttribute("aria-checked", "true");

  // 3. Com inscrição (recarrega): sem mensagem, chave ligada.
  await p.reload();
  await expect(chave(p)).toHaveAttribute("aria-checked", "true");
  await expect(mensagem(p)).toHaveCount(0);

  // 5. Em /perfil, desligar pela chave do topo mostra "Ativar avisos" no cartão.
  await p.goto("/perfil");
  await expect(p.getByRole("button", { name: "Desativar avisos" })).toBeVisible();
  await chave(p).click();
  await expect(p.getByRole("button", { name: "Ativar avisos" })).toBeVisible();
  await expect(chave(p)).toHaveAttribute("aria-checked", "false");

  // (a) POST com 500: exatamente 1 alerta, em /inicio e em /perfil.
  await p.route("**/api/push/inscricao", (r) => (r.request().method() === "POST" ? r.fulfill({ status: 500, body: "{}" }) : r.continue()));
  await p.getByRole("button", { name: "Ativar avisos" }).click();
  await expect(alertas(p)).toHaveCount(1);
  await expect(p.locator("section[data-tour=perfil-avisos]").getByRole("alert")).toHaveText("Não foi possível salvar a inscrição.");
  await p.goto("/inicio");
  await chave(p).click();
  await expect(alertas(p)).toHaveCount(1);
  await expect(alertas(p)).toHaveText("Não foi possível salvar a inscrição.");
  await p.unroute("**/api/push/inscricao");
  await ctx.close();
});

test("avisos: permissão negada", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  await simularPush(p, "denied", false);
  await entrar(p);

  // 6. Bloqueio nas telas iniciais; o toque não liga a chave.
  for (const rota of ["/inicio", "/lider/cultos"]) {
    await p.goto(rota);
    await expect(mensagem(p)).toContainText("Os avisos estão bloqueados.");
    await chave(p).click();
    await expect(chave(p)).toHaveAttribute("aria-checked", "false");
    expect(await semRolagemHorizontal(p)).toBe(true);
  }

  // 6 + (b). Em /agenda o toque mostra o texto; o 2º toque e a troca de rota fecham.
  await p.goto("/agenda");
  const texto = p.getByText("Os avisos estão bloqueados. Libere nas configurações do navegador para este site.");
  await expect(texto).toHaveCount(0);
  await chave(p).click();
  await expect(texto).toBeVisible();
  await chave(p).click();
  await expect(texto).toHaveCount(0);
  await chave(p).click();
  await expect(texto).toBeVisible();
  await p.locator(".top__link").click();
  await expect(p).toHaveURL(/\/perfil/);
  await expect(chave(p)).toBeVisible();
  await p.goto("/agenda");
  await expect(texto).toHaveCount(0);

  await ctx.close();
});

test("avisos: o topo não muda de largura entre a detecção e o resultado", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  await simularPush(p, "default", false);
  await entrar(p);
  // Nova página com a detecção travada: a chave fica desabilitada até a liberação.
  const lenta = await ctx.newPage();
  await simularPush(lenta, "default", false, true);
  await lenta.goto("/inicio");
  await expect(chave(lenta)).toBeDisabled();
  const antes = await larguraDoFim(lenta);
  await lenta.evaluate(() => (window as unknown as { liberarDeteccao: () => void }).liberarDeteccao());
  await expect(chave(lenta)).toBeEnabled();
  await expect(mensagem(lenta)).toBeVisible();
  expect(await larguraDoFim(lenta)).toBe(antes);
  await ctx.close();
});
