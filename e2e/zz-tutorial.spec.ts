import { expect, test } from "@playwright/test";
import postgres from "postgres";

// Roda depois de fluxo-principal.spec.ts (ordem alfabética), que cria o admin `admin@e2e.local`.
const SENHA = "senha-e2e-12345";
const URL_BANCO = `postgres://postgres:postgres@127.0.0.1:${process.env.PG_LOCAL_PORT}/postgres`;

test("tutorial do admin: abre pelo Perfil, não pula, navega e grava a conclusão", async ({ browser }) => {
  const pagina = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await pagina.goto("/entrar");
  await pagina.getByLabel("E-mail").fill("admin@e2e.local");
  await pagina.getByLabel("Senha", { exact: true }).fill(SENHA);
  await pagina.getByRole("button", { name: "Entrar" }).click();
  await expect(pagina).not.toHaveURL(/\/entrar/);

  await pagina.goto("/perfil");
  await pagina.getByRole("button", { name: "Ver o tutorial de novo" }).click();
  const dialogo = pagina.getByRole("dialog");
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByRole("button", { name: /pular|fechar/i })).toHaveCount(0);
  await pagina.keyboard.press("Escape");
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByRole("button", { name: "Voltar" })).toBeDisabled();

  const urls: string[] = [];
  pagina.on("framenavigated", (f) => {
    if (f === pagina.mainFrame()) urls.push(f.url());
  });

  const concluir = dialogo.getByRole("button", { name: "Concluir" });
  let viuMusicas = false;
  for (let i = 0; i < 40 && (await concluir.count()) === 0; i++) {
    const seguir = dialogo.getByRole("button", { name: "Seguir" });
    await expect(seguir).toBeEnabled({ timeout: 15_000 });
    if ((await dialogo.textContent())?.includes("Cadastre aqui as músicas do ministério")) viuMusicas = true;
    await seguir.click();
  }
  await expect(concluir).toBeEnabled({ timeout: 15_000 });
  expect(urls.some((u) => u.includes("/lider/equipe"))).toBe(true);
  expect(urls.some((u) => u.includes("/lider/escalar"))).toBe(true);
  expect(urls.some((u) => u.includes("/lider/musicas"))).toBe(true);
  expect(viuMusicas).toBe(true);

  await concluir.click();
  await expect(pagina.getByRole("dialog")).toHaveCount(0);
  const chaves = await pagina.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("servio:tutorial:")));
  expect(chaves).toEqual([]);

  const sql = postgres(URL_BANCO, { max: 1 });
  try {
    const [u] = await sql`select tutorial_concluido from usuarios where email = 'admin@e2e.local'`;
    expect(Object.keys(u.tutorial_concluido)).toContain("admin");
  } finally {
    await sql.end();
  }
});
