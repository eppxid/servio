import { expect, test, type Browser, type Page } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import postgres from "postgres";
import { aprovarEntrada, criarMinisterioComConvite, darFuncoes, tornarLider } from "./ajuda-equipe";

// Roda depois de fluxo-principal.spec.ts (ordem alfabética), que cria a igreja e o admin `admin@e2e.local`.
const SENHA = "senha-e2e-12345";
const URL_BANCO = `postgres://postgres:postgres@127.0.0.1:${process.env.PG_LOCAL_PORT}/postgres`;
const CELULAR = { viewport: { width: 390, height: 844 } };

async function entrarPorConvite(browser: Browser, link: string, nome: string, email: string): Promise<Page> {
  const pagina = await (await browser.newContext(CELULAR)).newPage();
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

type StatusItem = "pendente" | "confirmado" | "recusado";

/** Roda o SQL no banco do app. O PGlite atende uma conexão por vez e o app mantém a dele por instantes: tenta de novo se a nossa cair. */
async function noBanco<T>(fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  let resultado!: T;
  await expect(async () => {
    const sql = postgres(URL_BANCO, { max: 1 });
    try {
      resultado = await sql.begin(fn) as T;
    } finally {
      await sql.end({ timeout: 1 }).catch(() => {});
    }
  }).toPass({ timeout: 20_000 });
  return resultado;
}

/** Id da única função do ministério. */
const funcaoDoMinisterio = (ministerioId: number) =>
  noBanco(async (tx) => (await tx`select id from funcoes where ministerio_id = ${ministerioId} limit 1`)[0].id as number);

/** Põe um item na escala do ministério no culto, direto no banco. `email` nulo = vaga sem pessoa. Cria a escala se faltar. */
async function escalarItem(
  eventoId: number,
  ministerioId: number,
  funcaoId: number,
  email: string | null,
  status: StatusItem,
  escala: "rascunho" | "publicada" = "publicada",
) {
  await noBanco(async (tx) => {
    await tx`insert into escalas (igreja_id, evento_id, ministerio_id, status)
      select igreja_id, id, ${ministerioId}, ${escala} from eventos where id = ${eventoId}
      on conflict do nothing`;
    const [esc] = await tx`select id, igreja_id from escalas where evento_id = ${eventoId} and ministerio_id = ${ministerioId}`;
    await tx`insert into escala_itens (igreja_id, escala_id, funcao_id, usuario_id, status)
      values (${esc.igreja_id}, ${esc.id}, ${funcaoId}, (select id from usuarios where email = ${email}), ${status})`;
  });
}

test("líder compartilha a escala do mês, com situação e vagas, como imagem e como texto", async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  await admin.goto("/entrar");
  await admin.getByLabel("E-mail").fill("admin@e2e.local");
  await admin.getByLabel("Senha", { exact: true }).fill(SENHA);
  await admin.getByRole("button", { name: "Entrar" }).click();
  await expect(admin).not.toHaveURL(/\/entrar/);

  // 1. Dois ministérios, cada um com o seu líder.
  const meu = await criarMinisterioComConvite(admin, "Imagem Louvor", "Violão Img");
  const outro = await criarMinisterioComConvite(admin, "Imagem Outro", "Mesa Img");
  const lider = await entrarPorConvite(browser, meu.link, "Lider Imagem", "lider.img@e2e.local");
  await aprovarEntrada(admin, meu.id, "Lider Imagem");
  await tornarLider(admin, "Imagem Louvor", "Lider Imagem");
  await entrarPorConvite(browser, meu.link, "João Conceição", "joao.img@e2e.local");
  await aprovarEntrada(admin, meu.id, "João Conceição");
  await darFuncoes(admin, "João Conceição", ["Violão Img"]);
  const liderAlheio = await entrarPorConvite(browser, outro.link, "Lider Alheio Imagem", "alheio.img@e2e.local");
  await aprovarEntrada(admin, outro.id, "Lider Alheio Imagem");
  await tornarLider(admin, "Imagem Outro", "Lider Alheio Imagem");
  // Quem só existe para a escala ser semeada no banco.
  const NOME_LONGO = "Maria Aparecida de Nazaré dos Santos Albuquerque Montenegro de Vasconcelos Filha";
  await entrarPorConvite(browser, meu.link, NOME_LONGO, "longo.img@e2e.local");
  await entrarPorConvite(browser, meu.link, "Pedro Recusado Oculto", "recusado.img@e2e.local");
  await entrarPorConvite(browser, meu.link, "Rita Rascunho Secreta", "rascunho.img@e2e.local");

  // 2. Três cultos no mesmo mês, 6 meses à frente (os outros specs só criam cultos nos próximos 90 dias).
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const [ano, m] = hoje.split("-").map(Number);
  const mes = new Date(Date.UTC(ano, m + 5, 1)).toISOString().slice(0, 7);
  const ids: Record<string, number> = {};
  for (const [titulo, dia] of [
    ["Celebração Publicada", "10"],
    ["Ensaio Rascunho", "17"],
    ["Culto Sem Escala", "24"],
  ] as const) {
    await admin.goto("/eventos/novo");
    await admin.getByLabel("Título").fill(titulo);
    await admin.getByLabel("Data (do primeiro culto)").fill(`${mes}-${dia}`);
    await admin.getByLabel("Início").fill("19:00");
    await admin.getByRole("button", { name: "Salvar" }).click();
    await expect(admin).toHaveURL(/\/lider\/cultos/);
    await lider.goto(`/lider/escalar?mes=${mes}&ministerio=${meu.id}`);
    const href = await lider.getByRole("link", { name: new RegExp(titulo) }).getAttribute("href");
    ids[titulo] = Number(new URL(href!, "http://x").pathname.split("/").pop());
  }
  const funcao = await funcaoDoMinisterio(meu.id);
  const publicado = ids["Celebração Publicada"];
  await escalarItem(publicado, meu.id, funcao, "joao.img@e2e.local", "confirmado");
  await escalarItem(publicado, meu.id, funcao, "longo.img@e2e.local", "pendente");
  await escalarItem(publicado, meu.id, funcao, "recusado.img@e2e.local", "recusado");
  await escalarItem(ids["Ensaio Rascunho"], meu.id, funcao, "rascunho.img@e2e.local", "pendente", "rascunho");

  // 3. A rota devolve o PNG sem cache; o corpo fica gravado para a conferência visual.
  const rota = `/lider/relatorio/imagem?mes=${mes}&ministerio=${meu.id}`;
  const imagem = await lider.request.get(rota);
  expect(imagem.status()).toBe(200);
  expect(imagem.headers()["content-type"]).toBe("image/png");
  expect(imagem.headers()["cache-control"]).toContain("no-store");
  expect(imagem.headers()["cache-control"]).not.toContain("public");
  const corpo = await imagem.body();
  expect(corpo.length).toBeGreaterThan(1024);
  expect(corpo.subarray(1, 4).toString()).toBe("PNG");
  // Altura do PNG: 220 de título + publicado (70 + 3 linhas de 48) + montagem (70 + 48) + sem escala (70 + 48).
  expect([corpo.readUInt32BE(16), corpo.readUInt32BE(20)]).toEqual([1080, 220 + (70 + 3 * 48) + (70 + 48) + (70 + 48)]);
  await writeFile("docs/prints/relatorio-imagem.png", corpo);

  // Mês sem culto: 200, com a altura do aviso.
  const vazio = await lider.request.get(`/lider/relatorio/imagem?mes=2099-01&ministerio=${meu.id}`);
  expect(vazio.status()).toBe(200);
  const vazioCorpo = await vazio.body();
  expect([vazioCorpo.readUInt32BE(16), vazioCorpo.readUInt32BE(20)]).toEqual([1080, 220 + 70]);

  // 4. Sem sessão, parâmetro ruim e ministério alheio.
  const anonimo = await browser.newContext();
  expect((await anonimo.request.get(rota, { maxRedirects: 0 })).status()).toBe(401);
  for (const ruim of [`mes=xx&ministerio=${meu.id}`, `mes=${mes}`, `mes=${mes}&ministerio=abc`]) {
    expect((await lider.request.get(`/lider/relatorio/imagem?${ruim}`)).status(), ruim).toBe(400);
  }
  expect((await liderAlheio.request.get(rota)).status()).toBe(403);

  // 5. Copiar texto: situação de cada pessoa, vaga aberta, montagem e culto sem escala; nenhum nome de rascunho ou recusado.
  function confereTexto(texto: string, titulo: string) {
    expect(texto).toContain(`*Escala ${titulo} — `);
    expect(texto).toContain("· Celebração Publicada*");
    expect(texto).toContain("• Violão Img: João Conceição (confirmado)");
    expect(texto).toContain(`• Violão Img: ${NOME_LONGO} (aguardando)`);
    expect(texto).toContain("• Violão Img: vaga aberta");
    expect(texto).toContain("• Escala em montagem");
    expect(texto).toContain("• Sem escala");
    expect(texto).not.toContain("Rita Rascunho Secreta");
    expect(texto).not.toContain("Pedro Recusado Oculto");
  }
  await lider.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await lider.goto(`/lider/relatorio?mes=${mes}&ministerio=${meu.id}`);
  await lider.getByRole("button", { name: "Copiar texto" }).click();
  await expect(lider.getByRole("status").filter({ hasText: "Copiado" })).toBeVisible();
  const copiado = await lider.evaluate(() => navigator.clipboard.readText());
  confereTexto(copiado, "Imagem Louvor");
  await expect(lider.getByRole("link", { name: "WhatsApp", exact: true })).toHaveAttribute(
    "href",
    `https://wa.me/?text=${encodeURIComponent(copiado.replaceAll("\r\n", "\n"))}`,
  );

  // 6. Sem navigator.canShare (computador), o PNG é baixado.
  await lider.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "canShare", { value: undefined, configurable: true });
  });
  await lider.reload();
  const baixando = lider.waitForEvent("download");
  await lider.getByRole("button", { name: "Compartilhar imagem" }).click();
  expect((await baixando).suggestedFilename()).toBe(`escala-${meu.id}-${mes}.png`);
  await expect(lider.getByText("Não foi possível gerar a imagem")).toHaveCount(0);

  // 7. Compartilhamento recusado pelo navegador (toque vencido no iPhone): baixa em vez de mostrar erro.
  await lider.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(Navigator.prototype, "share", {
      value: () => Promise.reject(new DOMException("sem toque", "NotAllowedError")),
      configurable: true,
    });
  });
  await lider.reload();
  const reserva = lider.waitForEvent("download");
  await lider.getByRole("button", { name: "Compartilhar imagem" }).click();
  expect((await reserva).suggestedFilename()).toBe(`escala-${meu.id}-${mes}.png`);
  await expect(lider.getByText("Não foi possível gerar a imagem")).toHaveCount(0);

  // 8. Mês sem culto: sem botões e sem o aviso antigo.
  await lider.goto(`/lider/relatorio?mes=2099-01&ministerio=${meu.id}`);
  await expect(lider.getByText("Publique a escala do mês para compartilhar.")).toHaveCount(0);
  await expect(lider.getByRole("button", { name: "Compartilhar imagem" })).toHaveCount(0);
  await expect(lider.getByRole("button", { name: "Copiar texto" })).toHaveCount(0);

  // 9. Aba Cultos: o bloco recolhido copia o texto do ministério.
  await lider.goto(`/lider/cultos?mes=${mes}`);
  await lider.getByText("Compartilhar escala do mês", { exact: true }).click();
  const grupo = lider.getByRole("group", { name: "Compartilhar escala Imagem Louvor" });
  await grupo.getByRole("button", { name: "Copiar texto" }).click();
  await expect(grupo.getByRole("status").filter({ hasText: "Copiado" })).toBeVisible();
  confereTexto(await lider.evaluate(() => navigator.clipboard.readText()), "Imagem Louvor");
  await lider.goto(`/lider/cultos?mes=2099-01`);
  await expect(lider.getByText("Compartilhar escala do mês", { exact: true })).toHaveCount(0);

  // 10. Admin com ?todos=1 vê um grupo por ministério (o banco tem outros: confere só os deste spec).
  await admin.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await admin.goto(`/lider/cultos?mes=${mes}&todos=1`);
  await admin.getByText("Compartilhar escala do mês", { exact: true }).click();
  await expect(admin.getByRole("group", { name: "Compartilhar escala Imagem Louvor" })).toBeVisible();
  const grupoOutro = admin.getByRole("group", { name: "Compartilhar escala Imagem Outro" });
  await expect(grupoOutro).toBeVisible();
  await grupoOutro.getByRole("button", { name: "Copiar texto" }).click();
  await expect(grupoOutro.getByRole("status").filter({ hasText: "Copiado" })).toBeVisible();
  const textoOutro = await admin.evaluate(() => navigator.clipboard.readText());
  expect(textoOutro).toContain("*Escala Imagem Outro — ");
  expect(textoOutro).toContain("• Sem escala");
  expect(textoOutro).not.toContain("João Conceição");
});
