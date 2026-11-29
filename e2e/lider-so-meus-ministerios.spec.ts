import { criarMinisterioComConvite, tornarLider } from "./ajuda-equipe";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

// Roda depois de fluxo-principal.spec.ts (ordem alfabética), que cria a igreja e o admin `admin@e2e.local`.
const SENHA = "senha-e2e-12345";
const URL_BANCO = `postgres://postgres:postgres@127.0.0.1:${process.env.E2E_PG_PORT ?? "54329"}/postgres?max=1`;

// Sem isto o admin segue líder do "Louvor Solo" e os specs seguintes deixam de ver os outros ministérios.
test.afterAll(async () => {
  await new Promise((r) => setTimeout(r, 2500)); // o PGlite aceita uma conexão: espera o app soltar a dele
  const sql = postgres(URL_BANCO, { max: 1 });
  try {
    await sql`delete from membros_ministerio
      where usuario_id in (select id from usuarios where email = 'admin@e2e.local')
        and ministerio_id in (select id from ministerios where nome = 'Louvor Solo')`;
  } finally {
    await sql.end();
  }
});

function dataEmDias(dias: number) {
  const d = new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

test("admin líder só do Louvor vê só o Louvor; Ver todos mostra a Mídia; o repertório da Mídia é compartilhado", async ({
  browser,
}) => {
  const admin: Page = await (await browser.newContext({ viewport: { width: 1100, height: 900 } })).newPage();
  await admin.goto("/entrar");
  await admin.getByLabel("E-mail").fill("admin@e2e.local");
  await admin.getByLabel("Senha", { exact: true }).fill(SENHA);
  await admin.getByRole("button", { name: "Entrar" }).click();
  await expect(admin).not.toHaveURL(/\/entrar/);

  // 1. Dois ministérios novos; o admin lidera só o Louvor Solo.
  await criarMinisterioComConvite(admin, "Louvor Solo", "Violão Solo");
  const midia = await criarMinisterioComConvite(admin, "Midia Solo", "Tecnico Solo");
  await tornarLider(admin, "Louvor Solo", "Admin E2E");

  // 2. Um culto avulso daqui a 20 dias.
  const data = dataEmDias(20);
  await admin.goto("/eventos/novo");
  await admin.getByLabel("Título").fill("Culto Solo E2E");
  await admin.getByLabel("Data (do primeiro culto)").fill(data);
  await admin.getByLabel("Início").fill("19:00");
  await admin.getByRole("button", { name: "Salvar" }).click();
  await expect(admin).toHaveURL(/\/lider\/cultos/);

  // 3. Lista: só a pílula do Louvor Solo; com "Ver todos os ministérios" aparecem os dois.
  const dia = (ministerio: string) =>
    admin.getByRole("button", { name: new RegExp(`, ${Number(data.slice(8))} de [^,]+, .*${ministerio} sem escala`) });
  await admin.goto(`/lider/cultos?mes=${data.slice(0, 7)}`);
  await dia("Louvor Solo").click();
  const culto = admin.getByRole("link", { name: /Culto Solo E2E/ });
  await expect(culto.getByText("Louvor Solo")).toBeVisible();
  await expect(culto.getByText("Midia Solo")).toHaveCount(0);
  await admin.getByRole("link", { name: "Ver todos os ministérios" }).click();
  await expect(admin).toHaveURL(/todos=1/);
  await dia("Midia Solo").click();
  await expect(culto.getByText("Midia Solo")).toBeVisible();
  await expect(culto.getByText("Louvor Solo")).toBeVisible();

  // 4. Detalhe com todos=1: dá uma vaga à Mídia e põe uma música no repertório dela.
  await culto.click();
  await expect(admin).toHaveURL(/\/lider\/cultos\/\d+\?todos=1/);
  const eventoId = Number(new URL(admin.url()).pathname.split("/").pop());
  await expect(admin.getByRole("heading", { name: "Midia Solo" }).first()).toBeVisible();
  await admin.getByRole("button", { name: "Mais uma vaga de Tecnico Solo" }).click();
  await admin.getByRole("button", { name: "Salvar vagas de Midia Solo" }).click();
  await expect(admin.getByText("Vagas salvas")).toBeVisible();
  await admin.goto(`/escalas/${eventoId}/${midia.id}/repertorio`);
  await admin.getByPlaceholder("Título").first().fill("Música da Mídia");
  await admin.getByRole("button", { name: "Incluir", exact: true }).click();
  await expect(admin.getByText("Música da Mídia")).toBeVisible();

  // 5. Sem todos: não mostra as vagas da Mídia, mas o atalho do repertório dela (que tem música) aparece.
  await admin.goto(`/lider/cultos/${eventoId}`);
  await expect(admin.getByRole("heading", { name: "Louvor Solo" }).first()).toBeVisible();
  await expect(admin.getByRole("heading", { name: "Midia Solo" })).toHaveCount(0);
  await expect(admin.getByRole("link", { name: "Repertório", exact: true })).toHaveAttribute(
    "href",
    `/escalas/${eventoId}/${midia.id}/repertorio`,
  );
  await expect(admin.getByRole("link", { name: "Só os meus" })).toHaveCount(0);
  await admin.getByRole("link", { name: "Ver todos os ministérios" }).click();
  await expect(admin.getByRole("heading", { name: "Midia Solo" }).first()).toBeVisible();
});
