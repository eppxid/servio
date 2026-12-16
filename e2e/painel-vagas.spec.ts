import { expect, test } from "@playwright/test";
import postgres from "postgres";

// Roda depois de fluxo-principal.spec.ts (1 worker, ordem alfabética), que cria a igreja e o admin `admin@e2e.local`.
// A semente usa o sufixo "Painel Vagas" e é apagada antes e depois: o banco é um só e outros specs pegam o primeiro culto.
const SENHA = "senha-e2e-12345";
const SUFIXO = "Painel Vagas";
const T_PROXIMO = `Culto de celebração com um título extraordinariamente comprido sem quebra fácil ${SUFIXO}`;
const T_DEPOIS = `Culto da família ${SUFIXO}`;
const F_LONGA = `Operação de transmissão ao vivo e mixagem ${SUFIXO}`;
const F_OUTRA = `Iluminação cênica ${SUFIXO}`;
const F_DEPOIS = `Recepção ${SUFIXO}`;
const M_A = `Ministério de comunicação e tecnologia ${SUFIXO}`;
const M_B = `Ministério de louvor e adoração ${SUFIXO}`;

async function comBanco<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  let r!: T;
  await expect(async () => {
    const sql = postgres(`postgres://postgres:postgres@127.0.0.1:${process.env.PG_LOCAL_PORT}/postgres`, { max: 1 });
    try {
      r = await fn(sql);
    } finally {
      await sql.end({ timeout: 1 }).catch(() => {});
    }
  }).toPass({ timeout: 20_000 });
  return r;
}

const apagar = (sql: postgres.Sql) =>
  sql.begin(async (tx) => {
    const like = `%${SUFIXO}`;
    await tx`delete from escala_itens where escala_id in (select id from escalas where evento_id in (select id from eventos where titulo like ${like}))`;
    await tx`delete from usuarios where email = 'pessoa.painel.vagas@e2e.local'`;
    await tx`delete from escalas where evento_id in (select id from eventos where titulo like ${like})`;
    await tx`delete from eventos where titulo like ${like}`;
    await tx`delete from funcoes where nome like ${like}`;
    await tx`delete from ministerios where nome like ${like}`;
  });

const ids: { proximo: number; depois: number } = { proximo: 0, depois: 0 };

test.beforeAll(async () => {
  await new Promise((r) => setTimeout(r, 2500)); // o PGlite atende uma conexão só: espera o app soltar a dele
  await comBanco(async (sql) => {
    await apagar(sql);
    await sql.begin(async (tx) => {
      const [{ id: igreja }] = await tx`select igreja_id as id from usuarios where email = 'admin@e2e.local'`;
      const min = async (nome: string) =>
        (await tx`insert into ministerios (igreja_id, nome) values (${igreja}, ${nome}) returning id`)[0].id as number;
      const fun = async (m: number, nome: string) =>
        (await tx`insert into funcoes (igreja_id, ministerio_id, nome) values (${igreja}, ${m}, ${nome}) returning id`)[0]
          .id as number;
      const mA = await min(M_A);
      const mB = await min(M_B);
      const fLonga = await fun(mA, F_LONGA);
      const fOutra = await fun(mB, F_OUTRA);
      const fDepois = await fun(mA, F_DEPOIS);
      const culto = async (titulo: string, dias: number) =>
        (await tx`insert into eventos (igreja_id, titulo, inicio) values (${igreja}, ${titulo}, ${new Date(Date.now() + dias * 86_400_000)}) returning id`)[0]
          .id as number;
      const escala = async (evento: number, m: number) =>
        (await tx`insert into escalas (igreja_id, evento_id, ministerio_id, status) values (${igreja}, ${evento}, ${m}, 'publicada') returning id`)[0]
          .id as number;
      const [admin] = await tx`select id from usuarios where email = 'admin@e2e.local'`;
      ids.proximo = await culto(T_PROXIMO, 2);
      ids.depois = await culto(T_DEPOIS, 15);
      const eA = await escala(ids.proximo, mA);
      const eB = await escala(ids.proximo, mB);
      const eC = await escala(ids.depois, mA);
      // 2 vagas na mesma função, 1 em outra, 1 preenchida por outra pessoa que não o admin (usa a recusada = vaga).
      await tx`insert into escala_itens (igreja_id, escala_id, funcao_id) values
        (${igreja}, ${eA}, ${fLonga}), (${igreja}, ${eA}, ${fLonga}), (${igreja}, ${eB}, ${fOutra}),
        (${igreja}, ${eC}, ${fDepois})`;
      // Vaga preenchida: usa um usuário auxiliar da semente, apagado em `apagar()`.
      const [aux] = await tx`insert into usuarios (igreja_id, nome, email, senha_hash, consentimento_em, termos_versao)
        select igreja_id, ${"Pessoa " + SUFIXO}, 'pessoa.painel.vagas@e2e.local', senha_hash, consentimento_em, termos_versao
        from usuarios where id = ${admin.id} returning id`;
      await tx`insert into escala_itens (igreja_id, escala_id, funcao_id, usuario_id, status)
        values (${igreja}, ${eB}, ${fOutra}, ${aux.id}, 'confirmado')`;
    });
  });
});

test.afterAll(async () => {
  await new Promise((r) => setTimeout(r, 2500));
  await comBanco(apagar);
});

test("painel agrupa as vagas por culto e o toque abre o culto para escalar", async ({ browser }) => {
  const pagina = await (await browser.newContext({ viewport: { width: 375, height: 800 } })).newPage();
  await pagina.goto("/entrar");
  await pagina.getByLabel("E-mail").fill("admin@e2e.local");
  await pagina.getByLabel("Senha", { exact: true }).fill(SENHA);
  await pagina.getByRole("button", { name: "Entrar" }).click();
  await expect(pagina).not.toHaveURL(/\/entrar/);
  await pagina.goto("/painel");

  const prox = pagina.getByRole("region", { name: "Próximos 7 dias" });
  const depois = pagina.getByRole("region", { name: "Depois" });
  const a = prox.getByRole("link", { name: new RegExp(T_PROXIMO) });
  const b = depois.getByRole("link", { name: new RegExp(T_DEPOIS) });

  // Cada culto aparece uma vez, na seção certa.
  await expect(a).toHaveCount(1);
  await expect(b).toHaveCount(1);
  await expect(pagina.getByRole("link", { name: new RegExp(T_PROXIMO) })).toHaveCount(1);
  await expect(pagina.getByRole("link", { name: new RegExp(T_DEPOIS) })).toHaveCount(1);
  await expect(a).toContainText("faltam 3");
  await expect(a).toContainText("×2");
  await expect(a).toContainText(`${M_A} · ${F_LONGA} ×2`);
  await expect(a).toContainText(`${M_B} · ${F_OUTRA}`);
  await expect(a).toContainText("Escalar");
  await expect(b).toContainText("falta 1");
  await expect(b).toHaveAttribute("href", `/lider/cultos/${ids.depois}?todos=1`);

  // Sem corte nem rolagem horizontal a 375 px.
  for (const link of [a, b]) {
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const medidas = await link.evaluate((el) => {
      const itens = [...el.querySelectorAll("b, span")].filter((n) => n.children.length === 0 || n.tagName === "B");
      return itens.map((n) => ({
        texto: (n.textContent ?? "").slice(0, 30),
        corta: n.scrollWidth > n.clientWidth,
        direita: n.getBoundingClientRect().right,
      }));
    });
    for (const m of medidas) {
      expect(m.corta, `corte em "${m.texto}"`).toBe(false);
      expect(m.direita, `fora da tela em "${m.texto}"`).toBeLessThanOrEqual(375);
    }
  }
  const rolagem = await pagina.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(rolagem).toBeLessThanOrEqual(0);

  // O toque abre o culto, com a função na tela.
  await a.click();
  await expect(pagina).toHaveURL(new RegExp(`/lider/cultos/${ids.proximo}\\?todos=1$`));
  await expect(pagina.getByText(F_LONGA).first()).toBeVisible();
});
