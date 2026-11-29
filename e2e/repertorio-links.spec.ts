import { criarMinisterioComConvite, tornarLider } from "./ajuda-equipe";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

// Roda depois de fluxo-principal.spec.ts (ordem alfabética), que cria a igreja e o admin `admin@e2e.local`.
const SENHA = "senha-e2e-12345";
const URL_BANCO = `postgres://postgres:postgres@127.0.0.1:${process.env.E2E_PG_PORT ?? "54329"}/postgres?max=1`;

// Sem isto o admin segue líder do "Louvor Links" e os specs seguintes deixam de ver os outros ministérios.
test.afterAll(async () => {
  await new Promise((r) => setTimeout(r, 2500)); // o PGlite aceita uma conexão: espera o app soltar a dele
  const sql = postgres(URL_BANCO, { max: 1 });
  try {
    await sql`delete from membros_ministerio
      where usuario_id in (select id from usuarios where email = 'admin@e2e.local')
        and ministerio_id in (select id from ministerios where nome = 'Louvor Links')`;
  } finally {
    await sql.end();
  }
});

function dataEmDias(dias: number) {
  const d = new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

test("líder inclui música com YouTube e Cifra Club na lista de links; o player do YouTube respeita a CSP", async ({
  browser,
}) => {
  const contexto = await browser.newContext({ viewport: { width: 375, height: 812 } });
  try {
    const lider: Page = await contexto.newPage();
    const errosConsole: string[] = [];
    lider.on("console", (m) => {
      if (m.type() === "error") errosConsole.push(m.text());
    });

    await lider.goto("/entrar");
    await lider.getByLabel("E-mail").fill("admin@e2e.local");
    await lider.getByLabel("Senha", { exact: true }).fill(SENHA);
    await lider.getByRole("button", { name: "Entrar" }).click();
    await expect(lider).not.toHaveURL(/\/entrar/);

    // Ministério, culto avulso e uma vaga (a vaga cria a escala, que dá acesso ao repertório).
    const ministerio = await criarMinisterioComConvite(lider, "Louvor Links", "Violao Links");
    await tornarLider(lider, "Louvor Links", "Admin E2E");
    const data = dataEmDias(21);
    await lider.goto("/eventos/novo");
    await lider.getByLabel("Título").fill("Culto Links E2E");
    await lider.getByLabel("Data (do primeiro culto)").fill(data);
    await lider.getByLabel("Início").fill("19:00");
    await lider.getByRole("button", { name: "Salvar" }).click();
    await expect(lider).toHaveURL(/\/lider\/cultos/);
    await lider.goto(`/lider/cultos?mes=${data.slice(0, 7)}`);
    await lider
      .getByRole("button", { name: new RegExp(`, ${Number(data.slice(8))} de [^,]+, .*Louvor Links sem escala`) })
      .click();
    await lider.getByRole("link", { name: /Culto Links E2E/ }).click();
    await expect(lider).toHaveURL(/\/lider\/cultos\/\d+/);
    const eventoId = Number(new URL(lider.url()).pathname.split("/").pop());
    await lider.getByRole("button", { name: "Mais uma vaga de Violao Links" }).click();
    await lider.getByRole("button", { name: "Salvar vagas de Louvor Links" }).click();
    await expect(lider.getByText("Vagas salvas")).toBeVisible();

    // Formulário "Incluir música": começa com uma linha (Spotify); YouTube + Cifra Club.
    await lider.goto(`/escalas/${eventoId}/${ministerio.id}/repertorio`);
    const incluir = lider.locator("section", { has: lider.getByRole("heading", { name: "Incluir música" }) });
    await incluir.getByPlaceholder("Título").fill("Musica com links");
    await incluir.getByLabel("Provedor do link 1").selectOption({ label: "YouTube" });
    await incluir.getByLabel("Link 1", { exact: true }).fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await incluir.getByRole("button", { name: "+ Adicionar link" }).click();
    const opcoes = await incluir.getByLabel("Provedor do link 2").locator("option").allTextContents();
    expect(opcoes).not.toContain("YouTube");
    await incluir.getByLabel("Provedor do link 2").selectOption({ label: "Cifra Club" });
    await incluir.getByLabel("Link 2", { exact: true }).fill("https://www.cifraclub.com.br/hillsong/oceanos/");

    // 375 px: sem rolagem horizontal; select e URL sem sobreposição.
    const medidas = await lider.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(medidas).toBeLessThanOrEqual(0);
    for (const n of [1, 2]) {
      const s = await incluir.getByLabel(`Provedor do link ${n}`).boundingBox();
      const u = await incluir.getByLabel(`Link ${n}`, { exact: true }).boundingBox();
      expect(s && u).toBeTruthy();
      const lado = s!.x + s!.width <= u!.x + 1;
      const empilhado = s!.y + s!.height <= u!.y + 1;
      expect(lado || empilhado, `select e URL do link ${n} sobrepostos`).toBe(true);
    }

    await incluir.getByRole("button", { name: "Incluir", exact: true }).click();
    const musica = lider.getByRole("listitem").filter({ hasText: "Musica com links" });
    await expect(musica).toBeVisible();
    await expect(musica.getByRole("link", { name: "YouTube", exact: true })).toHaveAttribute(
      "href",
      /youtube\.com\/watch/,
    );
    await expect(musica.getByRole("link", { name: "Cifra Club", exact: true })).toBeVisible();
    await expect(musica.getByRole("link", { name: "Buscar no Spotify" })).toBeVisible();
    await expect(musica.getByRole("link", { name: "Buscar no Deezer" })).toBeVisible();

    // Player do YouTube: o iframe existe e a CSP (frame-src) não reclama.
    await musica.getByRole("button", { name: "Ver no YouTube" }).click();
    const frame = musica.locator("iframe");
    await expect(frame).toHaveAttribute("src", /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
    await lider.waitForTimeout(1500);
    expect(errosConsole.filter((e) => /Content Security Policy|frame-src/i.test(e))).toEqual([]);
  } finally {
    await contexto.close();
  }
});
