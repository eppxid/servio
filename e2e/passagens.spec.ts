import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";

// Roda depois de fluxo-principal.spec.ts (ordem alfabética, 1 worker), que cria a igreja e o admin `admin@e2e.local`.
// Pessoas, ministério, culto e escala entram direto no banco; as pessoas copiam a senha e o consentimento do admin.
const SENHA = "senha-e2e-12345";

function diaSp(d: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

async function entrar(browser: Browser, email: string): Promise<Page> {
  const pagina = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await pagina.goto("/entrar");
  await pagina.getByLabel("E-mail").fill(email);
  await pagina.getByLabel("Senha", { exact: true }).fill(SENHA);
  await pagina.getByRole("button", { name: "Entrar" }).click();
  await expect(pagina).not.toHaveURL(/\/entrar/);
  return pagina;
}

async function incluir(pagina: Page, categoria: string, referencia: string, versao?: string) {
  const form = pagina.getByRole("region", { name: "Incluir passagem" });
  await form.getByLabel("Categoria").selectOption({ label: categoria });
  await form.getByLabel("Referência").fill(referencia);
  if (versao) await form.getByLabel("Versão").selectOption(versao);
  await form.getByRole("button", { name: "Incluir", exact: true }).click();
}

test("líder registra as passagens do culto; o escalado vê na agenda; membro sem escala também inclui e edita", async ({
  browser,
}) => {
  const inicio = new Date(Date.now() + 9 * 86_400_000);
  let eventoId = 0;
  await new Promise((r) => setTimeout(r, 2500)); // o PGlite atende uma conexão só: espera o app soltar a dele
  await expect(async () => {
    const sql = postgres(`postgres://postgres:postgres@127.0.0.1:${process.env.PG_LOCAL_PORT}/postgres`, { max: 1 });
    try {
      await sql.begin(async (tx) => {
        const pessoa = async (nome: string, email: string) => {
          const [u] = await tx`insert into usuarios (igreja_id, nome, email, senha_hash, consentimento_em, termos_versao)
            select igreja_id, ${nome}, ${email}, senha_hash, consentimento_em, termos_versao
            from usuarios where email = 'admin@e2e.local' returning id, igreja_id`;
          return u;
        };
        const lider = await pessoa("Lia Passagens", "lia.passagens@e2e.local");
        const voluntario = await pessoa("Vitor Passagens", "vitor.passagens@e2e.local");
        await pessoa("Nara Passagens", "nara.passagens@e2e.local");
        const igreja = lider.igreja_id;
        const [ministerio] = await tx`insert into ministerios (igreja_id, nome) values (${igreja}, 'Mídia Passagens') returning id`;
        const [funcao] = await tx`insert into funcoes (igreja_id, ministerio_id, nome)
          values (${igreja}, ${ministerio.id}, 'Projeção') returning id`;
        await tx`insert into membros_ministerio (igreja_id, usuario_id, ministerio_id, papel, status) values
          (${igreja}, ${lider.id}, ${ministerio.id}, 'lider', 'aprovado'),
          (${igreja}, ${voluntario.id}, ${ministerio.id}, 'voluntario', 'aprovado')`;
        const [evento] = await tx`insert into eventos (igreja_id, titulo, inicio)
          values (${igreja}, 'Culto Passagens E2E', ${inicio}) returning id`;
        const [escala] = await tx`insert into escalas (igreja_id, evento_id, ministerio_id, status)
          values (${igreja}, ${evento.id}, ${ministerio.id}, 'publicada') returning id`;
        await tx`insert into escala_itens (igreja_id, escala_id, funcao_id, usuario_id)
          values (${igreja}, ${escala.id}, ${funcao.id}, ${voluntario.id})`;
        eventoId = evento.id;
      });
    } finally {
      await sql.end({ timeout: 1 }).catch(() => {});
    }
  }).toPass({ timeout: 20_000 });

  // Sem passagens, o Início do escalado oferece "Incluir passagens".
  const voluntario = await entrar(browser, "vitor.passagens@e2e.local");
  await voluntario.goto("/inicio");
  const proxima = voluntario.getByRole("region", { name: "Próxima escala" });
  await expect(proxima.getByRole("heading", { name: "Culto Passagens E2E" })).toBeVisible();
  await expect(proxima.getByRole("link", { name: "Incluir passagens" })).toBeVisible();
  await expect(voluntario.getByRole("link", { name: "Passagens dos cultos" })).toBeVisible();
  const semRolagem = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await semRolagem(voluntario)).toBeLessThanOrEqual(0);

  await voluntario.goto(`/agenda?dia=${diaSp(inicio)}`);
  await expect(voluntario.getByRole("dialog").getByRole("link", { name: "Incluir passagens" })).toBeVisible();

  // 1.Líder: tela do culto → atalho "Passagens" → duas inclusões.
  const lider = await entrar(browser, "lia.passagens@e2e.local");
  await lider.goto(`/lider/cultos/${eventoId}`);
  await lider.getByRole("navigation", { name: "Atalhos do culto" }).getByRole("link", { name: "Passagens" }).click();
  await expect(lider.getByRole("heading", { name: "Passagens", level: 1 })).toBeVisible();
  await incluir(lider, "Dízimos e ofertas", "1 crônicas 29:14 nvi");
  const dizimos = lider.getByRole("region", { name: "Dízimos e ofertas" });
  await expect(dizimos.getByText("1 Crônicas 29:14 (NVI)", { exact: true })).toBeVisible();
  await incluir(lider, "Pregação", "Lucas 21:1-3", "NVI");
  const pregacao = lider.getByRole("region", { name: "Pregação" });
  await expect(pregacao.getByText("Lucas 21:1-3 (NVI)", { exact: true })).toBeVisible();
  expect(await lider.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await incluir(lider, "Outros", "abc");
  await expect(lider.getByRole("alert").filter({ hasText: "Não reconheci a passagem" })).toBeVisible();
  await lider.goto(`/lider/cultos/${eventoId}`);
  await expect(lider.getByRole("link", { name: "Passagens (2)" })).toBeVisible();

  // 2. Escalado: Início e agenda mostram a contagem, abre a lista, inclui e exclui a própria passagem.
  await voluntario.goto("/inicio");
  await proxima.getByRole("link", { name: "Passagens · 2" }).click();
  await expect(voluntario).toHaveURL(new RegExp(`/culto/${eventoId}/passagens`));
  await expect(voluntario.getByText("Lucas 21:1-3 (NVI)", { exact: true })).toBeVisible();
  await voluntario.goto(`/agenda?dia=${diaSp(inicio)}`);
  await voluntario.getByRole("dialog").getByRole("link", { name: "Passagens (2)" }).click();
  await expect(voluntario).toHaveURL(new RegExp(`/culto/${eventoId}/passagens`));
  await expect(voluntario.getByText("Lucas 21:1-3 (NVI)", { exact: true })).toBeVisible();
  await expect(voluntario.getByRole("button", { name: /^Excluir/ })).toHaveCount(0);
  await expect(voluntario.getByRole("link", { name: "← Voltar" })).toHaveAttribute("href", "/inicio");
  await incluir(voluntario, "Leitura", "Salmos 23");
  await expect(voluntario.getByText("Salmos 23", { exact: true })).toBeVisible();
  await voluntario.getByRole("button", { name: "Excluir Salmos 23" }).click();
  await expect(voluntario.getByText("Passagem removida")).toBeVisible();
  await expect(voluntario.getByText("Salmos 23", { exact: true })).toHaveCount(0);

  // 3. Membro sem escala: /passagens → culto → inclui e edita; não vê "Excluir" na de outra pessoa.
  const fora = await entrar(browser, "nara.passagens@e2e.local");
  await fora.goto("/passagens");
  expect(await semRolagem(fora)).toBeLessThanOrEqual(0);
  await fora.getByRole("link", { name: /Culto Passagens E2E/ }).click();
  await expect(fora).toHaveURL(new RegExp(`/culto/${eventoId}/passagens`));
  await expect(fora.getByRole("button", { name: /^Excluir/ })).toHaveCount(0);
  await incluir(fora, "Outros", "Rute 1");
  await expect(fora.getByText("Rute 1", { exact: true })).toBeVisible();
  await fora.getByLabel("Editar Lucas 21:1-3 (NVI)").click();
  const aberta = fora.locator("details[open]");
  await aberta.getByLabel("Referência").fill("Lucas 21:4");
  expect(await semRolagem(fora)).toBeLessThanOrEqual(0);
  await aberta.getByRole("button", { name: "Salvar" }).click();
  await expect(fora.getByText("Passagem atualizada")).toBeVisible();
  await expect(fora.getByText("Lucas 21:4 (NVI)", { exact: true })).toBeVisible();
  await expect(fora.getByText("Lucas 21:1-3 (NVI)", { exact: true })).toHaveCount(0);
  await expect(fora.getByRole("button", { name: "Excluir Rute 1" })).toBeVisible();
  await expect(fora.getByRole("button", { name: "Excluir Lucas 21:4 (NVI)" })).toHaveCount(0);
});
