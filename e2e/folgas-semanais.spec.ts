import { expect, test } from "@playwright/test";
import { nomeDoDia, somarMes } from "../src/components/app/calendario-grade";

// Roda depois de fluxo-principal (ordem alfabética): o voluntário já existe no banco.
const SENHA = "senha-e2e-12345";

test("voluntário: folga toda quarta aparece no calendário e se altera só nas caixas", async ({ page: p }) => {
  await p.goto("/entrar");
  await p.getByLabel("E-mail").fill("voluntario@e2e.local");
  await p.getByLabel("Senha", { exact: true }).fill(SENHA);
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.waitForURL(/\/(inicio|agenda)/);

  await p.goto("/folgas");
  const quarta = p.getByRole("checkbox", { name: "quarta" });
  await quarta.check();
  await p.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(p.getByText("Folga semanal salva")).toBeVisible();

  await p.reload();
  await expect(quarta).toBeChecked();
  await expect(p.locator(".list .row").filter({ hasText: "Toda quarta" })).toBeVisible();

  // Próxima quarta depois de hoje, no fuso da igreja.
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const data = new Date(`${hoje}T12:00:00Z`);
  do data.setUTCDate(data.getUTCDate() + 1);
  while (data.getUTCDay() !== 3);
  const proxima = data.toISOString().slice(0, 10);
  if (proxima.slice(0, 7) === somarMes(hoje.slice(0, 7), 1)) {
    await p.getByRole("button", { name: "Próximo mês" }).click();
  }
  await p.getByRole("button", { name: new RegExp(`^${nomeDoDia(proxima)}, folga`) }).click();
  await expect(p.getByText("Folga toda quarta: altere em Folga toda semana")).toBeVisible();
  await expect(p.getByRole("button", { name: "Remover folga" })).toHaveCount(0);

  // Desmarca no fim: os testes seguintes contam as linhas de folga deste voluntário.
  await p.goto("/folgas");
  await quarta.uncheck();
  await p.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(p.getByText("Folga semanal salva")).toBeVisible();
  await expect(quarta).not.toBeChecked();
  await expect(p.getByText("Toda quarta", { exact: true })).toHaveCount(0);
});
