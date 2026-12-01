import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import { aprovarEntrada, criarMinisterioComConvite, tornarLider } from "./ajuda-equipe";

const SENHA = "senha-e2e-12345";
const URL_BANCO = `postgres://postgres:postgres@127.0.0.1:${process.env.E2E_PG_PORT ?? "54329"}/postgres?max=1`;

/**
 * Roda depois de `fluxo-principal.spec.ts` (ordem alfabética, 1 worker). Se rodar sozinho em banco
 * vazio, cria a igreja e, no fim, apaga tudo para devolver o banco como estava.
 */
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

async function entrarAdmin(browser: Browser): Promise<Page> {
  const admin = await (await browser.newContext()).newPage();
  await admin.goto("/entrar");
  if (/\/primeiro-acesso/.test(admin.url())) {
    igrejaCriadaAqui = true;
    await admin.getByLabel("Nome da igreja").fill("Igreja E2E");
    await admin.getByLabel("Seu nome").fill("Admin E2E");
    await admin.getByLabel("E-mail").fill("admin@e2e.local");
    await admin.getByLabel("Senha", { exact: true }).fill(SENHA);
    await admin.getByRole("checkbox").check();
    await admin.getByRole("button", { name: "Criar" }).click();
    await expect(admin).toHaveURL(/\/lider\/configurar/);
  } else {
    await admin.getByLabel("E-mail").fill("admin@e2e.local");
    await admin.getByLabel("Senha", { exact: true }).fill(SENHA);
    await admin.getByRole("button", { name: "Entrar" }).click();
    await expect(admin).not.toHaveURL(/\/entrar/);
  }
  return admin;
}

/** Cria a conta pelo link do convite do ministério e pede a entrada. */
async function pedirEntrada(browser: Browser, link: string, nome: string, email: string) {
  const pagina = await (await browser.newContext()).newPage();
  await pagina.goto(link);
  await pagina.getByLabel("Nome", { exact: true }).fill(nome);
  await pagina.getByLabel("E-mail").fill(email);
  await pagina.getByLabel("Senha", { exact: true }).fill(SENHA);
  await pagina.getByRole("checkbox").check();
  await pagina.getByRole("button", { name: "Criar conta e pedir para entrar" }).click();
  await pagina.getByRole("button", { name: "Enviar pedido" }).click();
  await expect(pagina.getByRole("heading", { name: "Pedido enviado" })).toBeVisible();
}

test("só o admin inclui pessoa já cadastrada; o líder não admin gera link só de voluntário do ministério", async ({ browser }) => {
  const admin = await entrarAdmin(browser);
  const a = await criarMinisterioComConvite(admin, "Louvor Incluir", "Violão");
  const b = await criarMinisterioComConvite(admin, "Midia Incluir", "Camera");

  await pedirEntrada(browser, b.link, "Zeca Voluntario", "zeca@e2e.local");
  await pedirEntrada(browser, b.link, "Bia Voluntaria", "bia@e2e.local");
  await pedirEntrada(browser, a.link, "Lia Lider", "lia@e2e.local");
  await aprovarEntrada(admin, b.id, "Zeca Voluntario");
  await aprovarEntrada(admin, b.id, "Bia Voluntaria");
  await aprovarEntrada(admin, a.id, "Lia Lider");
  await tornarLider(admin, "Louvor Incluir", "Lia Lider");

  // Líder não-admin: a seção de incluir não aparece; ele usa o convite.
  const lider = await (await browser.newContext()).newPage();
  await lider.goto("/entrar");
  await lider.getByLabel("E-mail").fill("lia@e2e.local");
  await lider.getByLabel("Senha", { exact: true }).fill(SENHA);
  await lider.getByRole("button", { name: "Entrar" }).click();
  await expect(lider).not.toHaveURL(/\/entrar/);
  await lider.goto(`/lider/equipe?ministerio=${a.id}&aba=membros`);
  await expect(lider.getByRole("region", { name: "Convidar pessoa" })).toBeVisible();
  await expect(lider.getByRole("region", { name: "Incluir pessoa já cadastrada" })).toHaveCount(0);

  // Admin: inclui como voluntário (busca sem acento nem caixa) e como líder.
  await admin.goto(`/lider/equipe?ministerio=${a.id}&aba=membros`);
  const secaoAdmin = admin.getByRole("region", { name: "Incluir pessoa já cadastrada" });
  await secaoAdmin.getByLabel("Buscar pessoa cadastrada").fill("ZÉCA");
  await secaoAdmin.getByRole("button", { name: /Zeca Voluntario · Midia Incluir/ }).click();
  await secaoAdmin.getByRole("button", { name: "Incluir" }).click();
  await expect(admin.getByText("Pessoa incluída no ministério.")).toBeVisible();
  await expect(admin.getByRole("button", { name: /Zeca Voluntario/ })).toBeVisible();
  await secaoAdmin.getByLabel("Buscar pessoa cadastrada").fill("zeca");
  await expect(secaoAdmin.getByText("Ninguém encontrado.")).toBeVisible();
  await secaoAdmin.getByLabel("Buscar pessoa cadastrada").fill("bia");
  await secaoAdmin.getByRole("button", { name: /Bia Voluntaria/ }).click();
  await secaoAdmin.getByLabel("Incluir como").selectOption({ label: "Líder do ministério" });
  await secaoAdmin.getByRole("button", { name: "Incluir" }).click();
  await expect(admin.getByText("Pessoa incluída no ministério.")).toBeVisible();
  await expect(admin.getByRole("button", { name: /Bia Voluntaria/ })).toBeVisible();

  // Líder não-admin: gera o link do voluntário do ministério, sem o token na URL; para a líder Bia, não.
  await lider.goto(`/lider/equipe?ministerio=${a.id}&aba=membros`);
  await lider.getByRole("button", { name: /Bia Voluntaria/ }).click();
  await expect(lider.getByRole("button", { name: "Gerar link de acesso" })).toHaveCount(0);
  await lider.goto(`/lider/equipe?ministerio=${a.id}&aba=membros`);
  await lider.getByRole("button", { name: /Zeca Voluntario/ }).click();
  await lider.getByRole("button", { name: "Gerar link de acesso" }).click();
  await expect(lider.getByLabel("Link do convite")).toHaveValue(/\/acesso\/[0-9a-f]{64}$/);
  expect(lider.url()).not.toContain("acesso=");
  await lider.reload();
  await expect(lider.getByRole("button", { name: "Gerar convite" })).toBeVisible();
  await expect(lider.getByLabel("Link do convite")).toHaveCount(0);
});
