import { criarMinisterioComConvite, tornarLider } from "./ajuda-equipe";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

// Roda depois de fluxo-principal.spec.ts (ordem alfabética), que cria a igreja e o admin `admin@e2e.local`.
const SENHA = "senha-e2e-12345";
const URL_BANCO = `postgres://postgres:postgres@127.0.0.1:${process.env.E2E_PG_PORT ?? "54329"}/postgres?max=1`;

// Sem isto o admin segue líder do "Louvor Busca" e os specs seguintes deixam de ver os outros ministérios.
test.afterAll(async () => {
  await new Promise((r) => setTimeout(r, 2500)); // o PGlite aceita uma conexão: espera o app soltar a dele
  const sql = postgres(URL_BANCO, { max: 1 });
  try {
    await sql`delete from membros_ministerio
      where usuario_id in (select id from usuarios where email = 'admin@e2e.local')
        and ministerio_id in (select id from ministerios where nome = 'Louvor Busca')`;
  } finally {
    await sql.end();
  }
});

function dataEmDias(dias: number) {
  const d = new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

const SUGESTOES = [
  {
    titulo: "Bondade de Deus",
    artista: "Isaias Saad",
    capa: "/icons/icone-192.png", // arquivo de public/: prova que a capa carrega sob a CSP
    isrc: "BRABC2400001",
    links: [{ provedor: "spotify", url: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC" }],
  },
  {
    titulo: "Bondade de Deus (Ao Vivo)",
    artista: "Casa Worship",
    capa: null,
    isrc: null,
    links: [{ provedor: "spotify", url: "https://open.spotify.com/track/1111111111111111111111" }],
  },
];

test("líder busca música pelo título, escolhe a sugestão e o formulário preenche título, artista e links", async ({
  browser,
}) => {
  const contexto = await browser.newContext({ viewport: { width: 375, height: 812 } });
  try {
    const lider: Page = await contexto.newPage();
    const errosConsole: string[] = [];
    lider.on("console", (m) => {
      if (m.type() === "error") errosConsole.push(m.text());
    });

    // Sem rede externa: as duas rotas são simuladas.
    const buscas: string[] = [];
    await lider.route(/\/api\/musicas\/busca/, async (rota) => {
      const q = new URL(rota.request().url()).searchParams.get("q") ?? "";
      buscas.push(q);
      await rota.fulfill({ json: { sugestoes: /vazio/i.test(q) ? [] : SUGESTOES } });
    });
    await lider.route(/\/api\/musicas\/deezer/, async (rota) => {
      await rota.fulfill({ json: { url: "https://www.deezer.com/track/3135556" } });
    });

    await lider.goto("/entrar");
    await lider.getByLabel("E-mail").fill("admin@e2e.local");
    await lider.getByLabel("Senha", { exact: true }).fill(SENHA);
    await lider.getByRole("button", { name: "Entrar" }).click();
    await expect(lider).not.toHaveURL(/\/entrar/);

    const ministerio = await criarMinisterioComConvite(lider, "Louvor Busca", "Violao Busca");
    await tornarLider(lider, "Louvor Busca", "Admin E2E");
    const data = dataEmDias(22);
    await lider.goto("/eventos/novo");
    await lider.getByLabel("Título").fill("Culto Busca E2E");
    await lider.getByLabel("Data (do primeiro culto)").fill(data);
    await lider.getByLabel("Início").fill("19:00");
    await lider.getByRole("button", { name: "Salvar" }).click();
    await expect(lider).toHaveURL(/\/lider\/cultos/);
    await lider.goto(`/lider/cultos?mes=${data.slice(0, 7)}`);
    await lider
      .getByRole("button", { name: new RegExp(`, ${Number(data.slice(8))} de [^,]+, .*Louvor Busca sem escala`) })
      .click();
    await lider.getByRole("link", { name: /Culto Busca E2E/ }).click();
    await expect(lider).toHaveURL(/\/lider\/cultos\/\d+/);
    const eventoId = Number(new URL(lider.url()).pathname.split("/").pop());
    await lider.getByRole("button", { name: "Mais uma vaga de Violao Busca" }).click();
    await lider.getByRole("button", { name: "Salvar vagas de Louvor Busca" }).click();
    await expect(lider.getByText("Vagas salvas")).toBeVisible();

    await lider.goto(`/escalas/${eventoId}/${ministerio.id}/repertorio`);
    const incluir = lider.locator("section", { has: lider.getByRole("heading", { name: "Incluir música" }) });
    const titulo = incluir.getByPlaceholder("Título");
    const lista = incluir.getByRole("listbox", { name: "Sugestões de música" });
    const opcoes = lista.getByRole("option");
    const digitar = async (texto: string) => {
      await titulo.fill("");
      await titulo.pressSequentially(texto);
    };

    // Menos de 3 letras: sem busca.
    await digitar("Bo");
    await lider.waitForTimeout(700);
    expect(buscas).toEqual([]);
    await expect(lista).toHaveCount(0);

    // Digita: aparecem as sugestões, com a capa carregada (CSP).
    await digitar("Bondade de Deus");
    await expect(opcoes).toHaveCount(2);
    await expect(opcoes.first()).toContainText("Isaias Saad");
    await expect(opcoes.first()).toContainText("Spotify");
    await expect
      .poll(() => opcoes.first().locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth))
      .toBeGreaterThan(0);

    // Teclado: setas navegam, Esc fecha.
    await titulo.press("ArrowDown");
    await titulo.press("ArrowDown");
    await titulo.press("ArrowUp");
    await expect(opcoes.first()).toHaveAttribute("aria-selected", "true");
    await expect(titulo).toHaveAttribute("aria-activedescendant", /.+/);
    await titulo.press("Escape");
    await expect(lista).toHaveCount(0);
    await expect(lider).toHaveURL(/repertorio/); // Esc não envia o formulário

    // Enter escolhe a sugestão ativa e preenche tudo (sem enviar o formulário).
    await digitar("Bondade de Deus");
    await expect(opcoes).toHaveCount(2);
    await titulo.press("ArrowDown");
    await titulo.press("Enter");
    await expect(lista).toHaveCount(0);
    await expect(titulo).toHaveValue("Bondade de Deus");
    await expect(incluir.getByPlaceholder("Artista")).toHaveValue("Isaias Saad");
    await expect(incluir.getByLabel("Provedor do link 1")).toHaveValue("spotify");
    await expect(incluir.getByLabel("Link 1", { exact: true })).toHaveValue(/open\.spotify\.com\/track\/4uLU6hMCjMI75M1A2tKUQC/);
    // O link do Deezer chega pelo ISRC, só da sugestão escolhida.
    await expect(incluir.getByLabel("Provedor do link 2")).toHaveValue("deezer");
    await expect(incluir.getByLabel("Link 2", { exact: true })).toHaveValue("https://www.deezer.com/track/3135556");

    // Escolher de novo (pelo toque) não duplica a linha do Spotify.
    await digitar("Bondade de Deus");
    await opcoes.nth(1).click();
    await expect(titulo).toHaveValue("Bondade de Deus (Ao Vivo)");
    await expect(incluir.getByLabel("Link 1", { exact: true })).toHaveValue(/1111111111111111111111/);
    await expect(incluir.getByLabel(/^Provedor do link/)).toHaveCount(2);
    const comSpotify = await incluir
      .locator('select[name="linkProvedor"]')
      .evaluateAll((sel) => sel.filter((x) => (x as HTMLSelectElement).value === "spotify").length);
    expect(comSpotify).toBe(1);
    // A 2ª sugestão não tem ISRC: o link do Deezer da 1ª (outra faixa) é limpo.
    await expect(incluir.getByLabel("Link 2", { exact: true })).toHaveValue("");

    // Rota sem resultado: aviso e formulário segue funcionando.
    await digitar("vazio total");
    await expect(incluir.getByText("Sem sugestões agora. Preencha à mão.")).toBeVisible();
    await expect(lista).toHaveCount(0);

    // Salva com a sugestão: aparece com o link do Spotify.
    await digitar("Bondade de Deus");
    await opcoes.first().click();
    await incluir.getByRole("button", { name: "Incluir", exact: true }).click();
    const musica = lider.getByRole("listitem").filter({ hasText: "Bondade de Deus" });
    await expect(musica).toBeVisible();
    await expect(musica.getByText("Isaias Saad")).toBeVisible();
    await expect(musica.getByRole("link", { name: "Spotify", exact: true })).toHaveAttribute(
      "href",
      /open\.spotify\.com\/track\/4uLU6hMCjMI75M1A2tKUQC/,
    );

    // Salvar sem usar a sugestão continua funcionando (digitação livre).
    const incluir2 = lider.locator("section", { has: lider.getByRole("heading", { name: "Incluir música" }) });
    // Depois de incluir, o formulário volta vazio (campos controlados incluídos).
    await expect(incluir2.getByPlaceholder("Título")).toHaveValue("");
    await expect(incluir2.getByPlaceholder("Artista")).toHaveValue("");
    await incluir2.getByPlaceholder("Título").fill("Musica livre vazio");
    await expect(incluir2.getByText("Sem sugestões agora. Preencha à mão.")).toBeVisible();
    await incluir2.getByPlaceholder("Título").fill("Musica livre");
    await incluir2.getByRole("button", { name: "Incluir", exact: true }).click();
    await expect(lider.getByRole("listitem").filter({ hasText: "Musica livre" })).toBeVisible();

    expect(errosConsole.filter((e) => /Content Security Policy|img-src/i.test(e))).toEqual([]);
  } finally {
    await contexto.close();
  }
});
