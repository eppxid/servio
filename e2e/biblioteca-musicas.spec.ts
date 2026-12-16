import { criarMinisterioComConvite, tornarLider } from "./ajuda-equipe";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import postgres from "postgres";

// Roda antes de `fluxo-principal.spec.ts` (ordem alfabética, 1 worker), que espera o banco vazio.
// Se este spec criou a igreja, apaga tudo no fim; senão só tira a liderança do admin.
test.describe.configure({ mode: "serial" });

const SENHA = "senha-e2e-12345";
const URL_BANCO = `postgres://postgres:postgres@127.0.0.1:${process.env.E2E_PG_PORT ?? "54329"}/postgres?max=1`;
const MINISTERIO = "Louvor Biblioteca";
const MUSICA = "Bondade E2E";

let contexto: BrowserContext;
let lider: Page;
let repertorio: string;
let biblioteca: string;
let igrejaCriadaAqui = false;

// Sem isto o admin segue líder deste ministério e os specs seguintes deixam de ver os outros.
test.afterAll(async () => {
  await contexto?.close();
  await new Promise((r) => setTimeout(r, 2500)); // o PGlite aceita uma conexão: espera o app soltar a dele
  const sql = postgres(URL_BANCO, { max: 1 });
  try {
    if (igrejaCriadaAqui) await sql`truncate table igrejas restart identity cascade`;
    else
      await sql`delete from membros_ministerio
        where usuario_id in (select id from usuarios where email = 'admin@e2e.local')
          and ministerio_id in (select id from ministerios where nome = ${MINISTERIO})`;
  } finally {
    await sql.end();
  }
});

function dataEmDias(dias: number) {
  const d = new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

const secaoIncluir = () => lider.locator("section", { has: lider.getByRole("heading", { name: "Incluir música" }) });
const doCulto = (titulo: string) => lider.locator("ol > li").filter({ hasText: titulo });
const daBiblioteca = (titulo: string) =>
  lider.getByRole("list", { name: "Músicas da biblioteca" }).locator("li").filter({ hasText: titulo });

async function escolher(titulo: string) {
  const incluir = secaoIncluir();
  await incluir.getByRole("combobox", { name: "Da biblioteca" }).fill(titulo.slice(0, 6));
  await incluir.getByRole("option", { name: new RegExp(titulo) }).click();
  await expect(incluir.getByPlaceholder("Título")).toHaveValue(titulo);
}

test("líder cadastra a música, escolhe no culto com outro tom e a biblioteca não muda", async ({ browser }) => {
  test.setTimeout(240_000);
  contexto = await browser.newContext({ viewport: { width: 375, height: 812 } });
  lider = await contexto.newPage();

  await lider.goto("/entrar");
  if (/\/primeiro-acesso/.test(lider.url())) {
    igrejaCriadaAqui = true;
    await lider.getByLabel("Nome da igreja").fill("Igreja Biblioteca E2E");
    await lider.getByLabel("Seu nome").fill("Admin E2E");
    await lider.getByLabel("E-mail").fill("admin@e2e.local");
    await lider.getByLabel("Senha", { exact: true }).fill(SENHA);
    await lider.getByRole("checkbox").check();
    await lider.getByRole("button", { name: "Criar" }).click();
    await expect(lider).toHaveURL(/\/lider\/configurar/);
  } else {
    await lider.getByLabel("E-mail").fill("admin@e2e.local");
    await lider.getByLabel("Senha", { exact: true }).fill(SENHA);
    await lider.getByRole("button", { name: "Entrar" }).click();
    await expect(lider).not.toHaveURL(/\/entrar/);
  }

  // Ministério, culto avulso e uma vaga (a vaga cria a escala, que dá acesso ao repertório).
  const ministerio = await criarMinisterioComConvite(lider, MINISTERIO, "Violao Biblioteca");
  await tornarLider(lider, MINISTERIO, "Admin E2E");
  const data = dataEmDias(23);
  await lider.goto("/eventos/novo");
  await lider.getByLabel("Título").fill("Culto Biblioteca E2E");
  await lider.getByLabel("Data (do primeiro culto)").fill(data);
  await lider.getByLabel("Início").fill("19:00");
  await lider.getByRole("button", { name: "Salvar" }).click();
  await expect(lider).toHaveURL(/\/lider\/cultos/);
  await lider.goto(`/lider/cultos?mes=${data.slice(0, 7)}`);
  await lider
    .getByRole("button", { name: new RegExp(`, ${Number(data.slice(8))} de [^,]+, .*${MINISTERIO} sem escala`) })
    .click();
  await lider.getByRole("link", { name: /Culto Biblioteca E2E/ }).click();
  await expect(lider).toHaveURL(/\/lider\/cultos\/\d+/);
  const eventoId = Number(new URL(lider.url()).pathname.split("/").pop());
  await lider.getByRole("button", { name: "Mais uma vaga de Violao Biblioteca" }).click();
  await lider.getByRole("button", { name: `Salvar vagas de ${MINISTERIO}` }).click();
  await expect(lider.getByText("Vagas salvas")).toBeVisible();
  repertorio = `/escalas/${eventoId}/${ministerio.id}/repertorio`;
  biblioteca = `/lider/musicas?ministerio=${ministerio.id}`;

  // 0. A aba "Músicas" leva à biblioteca a 375 px, com 5 abas sem corte nem rolagem horizontal.
  await lider.goto("/lider/cultos");
  const abas = lider.getByRole("navigation", { name: "Principal" });
  for (const r of ["Cultos", "Músicas", "Escalar", "Equipe", "Painel"]) await expect(abas.getByRole("link", { name: r })).toBeVisible();
  const medidas = await lider.evaluate(() => ({
    barra: document.querySelector(".tabbar")!.scrollWidth <= window.innerWidth,
    corpo: document.body.scrollWidth <= window.innerWidth,
    links: [...document.querySelectorAll(".tabbar a")].every((a) => a.scrollWidth <= a.clientWidth),
  }));
  expect(medidas).toEqual({ barra: true, corpo: true, links: true });
  await abas.getByRole("link", { name: "Músicas" }).click();
  await expect(lider).toHaveURL(/\/lider\/musicas$/);
  await expect(abas.getByRole("link", { name: "Músicas" })).toHaveAttribute("aria-current", "page");
  await expect(lider.getByText(MINISTERIO, { exact: true }).first()).toBeVisible(); // a aba abriu o ministério do spec
  const livre = lider.locator("section", { has: lider.getByRole("heading", { name: "Incluir na biblioteca" }) });
  await livre.getByPlaceholder("Título").fill("Aba E2E");
  await livre.getByPlaceholder("Artista").fill("Banda Aba"); // sai do título e fecha a lista de sugestões
  await livre.getByRole("button", { name: "Incluir", exact: true }).click();
  await expect(lider.getByText("Música incluída na biblioteca")).toBeVisible();
  await expect(daBiblioteca("Aba E2E")).toBeVisible();
  await lider.getByLabel("Buscar na biblioteca").fill("Aba");
  await lider.getByRole("button", { name: "Buscar" }).click();
  await expect(lider).toHaveURL(/busca=Aba/);
  await expect(daBiblioteca("Aba E2E")).toBeVisible();
  await expect(abas.getByRole("link", { name: "Músicas" })).toHaveAttribute("aria-current", "page");
  lider.once("dialog", (d) => d.accept());
  await daBiblioteca("Aba E2E").getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(daBiblioteca("Aba E2E")).toHaveCount(0);

  // 1. Cadastro na biblioteca, a partir do link na tela do repertório.
  await lider.goto(repertorio);
  await expect(secaoIncluir().getByText("A biblioteca deste ministério está vazia.")).toBeVisible();
  await lider.getByRole("link", { name: "Biblioteca de músicas" }).click();
  await expect(lider).toHaveURL(new RegExp(`/lider/musicas\\?ministerio=${ministerio.id}`));
  await expect(lider.getByText("A biblioteca deste ministério está vazia.")).toBeVisible();
  const nova = lider.locator("section", { has: lider.getByRole("heading", { name: "Incluir na biblioteca" }) });
  await nova.getByPlaceholder("Título").fill(MUSICA);
  await nova.getByPlaceholder("Artista").fill("Banda E2E");
  await nova.getByPlaceholder("Tom").fill("A");
  await nova.getByLabel("BPM").fill("72");
  await nova.getByLabel("Provedor do link 1").selectOption({ label: "YouTube" });
  await nova.getByLabel("Link 1", { exact: true }).fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await nova.getByRole("button", { name: "Incluir", exact: true }).click();
  await expect(lider.getByText("Música incluída na biblioteca")).toBeVisible();
  await expect(daBiblioteca(MUSICA)).toContainText("Tom A");
  await expect(daBiblioteca(MUSICA)).toContainText("BPM 72");
  expect(await lider.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // 2. No culto: escolhe da biblioteca, troca o tom e inclui.
  await lider.goto(repertorio);
  const incluir = secaoIncluir();
  await incluir.getByRole("combobox", { name: "Da biblioteca" }).fill("nao existe");
  await expect(incluir.getByText("Nenhuma música encontrada na biblioteca.")).toBeVisible();
  await escolher(MUSICA);
  await expect(incluir.getByPlaceholder("Artista")).toHaveValue("Banda E2E");
  await expect(incluir.getByPlaceholder("Tom")).toHaveValue("A");
  await expect(incluir.getByLabel("Link 1", { exact: true })).toHaveValue(/dQw4w9WgXcQ/);
  await expect(incluir.getByLabel("Salvar na biblioteca")).toHaveCount(0);
  await incluir.getByPlaceholder("Tom").fill("C");
  await incluir.getByRole("button", { name: "Incluir", exact: true }).click();

  // 3. A lista do culto mostra o tom novo e o BPM; o formulário volta vazio.
  await expect(lider.getByText("Música incluída")).toBeVisible();
  await expect(doCulto(MUSICA)).toContainText("Tom C");
  await expect(doCulto(MUSICA)).toContainText("BPM 72");
  await expect(doCulto(MUSICA).getByRole("link", { name: "YouTube", exact: true })).toBeVisible();
  await expect(incluir.getByPlaceholder("Título")).toHaveValue("");
  await expect(incluir.getByPlaceholder("Tom")).toHaveValue("");
  await expect(incluir.getByLabel("Salvar na biblioteca")).toBeChecked();

  // 4. A biblioteca continua com o tom original.
  await lider.goto(biblioteca);
  await expect(daBiblioteca(MUSICA)).toContainText("Tom A");
});

test("alterar o título depois de escolher cria uma música nova", async () => {
  await lider.goto(repertorio);
  const incluir = secaoIncluir();
  await escolher(MUSICA);
  await incluir.getByPlaceholder("Título").fill("Outra E2E");
  await expect(incluir.getByLabel("Salvar na biblioteca")).toBeChecked();
  await incluir.getByRole("button", { name: "Incluir", exact: true }).click();
  await expect(doCulto("Outra E2E")).toBeVisible();
  await expect(doCulto("Outra E2E")).not.toContainText("BPM");

  await lider.goto(biblioteca);
  await expect(daBiblioteca("Outra E2E")).toBeVisible();
  await expect(daBiblioteca(MUSICA)).toContainText("BPM 72");
});

test("excluir da biblioteca mantém o item no culto", async () => {
  await lider.goto(biblioteca);
  lider.once("dialog", (d) => d.accept());
  await daBiblioteca(MUSICA).getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(lider.getByText("Música excluída da biblioteca")).toBeVisible();
  await expect(daBiblioteca(MUSICA)).toHaveCount(0);

  await lider.goto(repertorio);
  await expect(doCulto(MUSICA)).toContainText("Tom C");
  await expect(doCulto(MUSICA)).not.toContainText("BPM");
});
