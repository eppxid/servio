import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { hashSenha, type AnyDb } from "@/lib/auth-core";
import {
  ErroAcesso,
  aceitarConvite,
  arquivarMinisterio,
  cadastrarPorConvite,
  conviteValido,
  criarFuncao,
  criarMinisterio,
  decidirMembro,
  definirAcessoAdmin,
  definirAdmin,
  definirLider,
  definirSenhaTemporaria,
  ErroUltimoAdmin,
  gerarConvite,
  incluirPessoaNoMinisterio,
  pessoasParaIncluir,
  precisaDefinirAcesso,
  VALIDADE_CONVITE_MS,
  type Ator,
} from "@/lib/ministerios/nucleo";

let db: AnyDb;
let admin: Ator;
let lider: Ator;
let voluntario: Ator;
let outroLider: Ator;
let minId: number;
let outroMinId: number;

async function usuario(igrejaId: number, email: string, papelGlobal: Ator["papelGlobal"] = "voluntario") {
  const [u] = await db
    .insert(schema.usuarios)
    .values({ igrejaId, nome: email, email, senhaHash: await hashSenha("senha-12345"), papelGlobal })
    .returning();
  return { id: u.id, igrejaId, papelGlobal } as Ator;
}

beforeAll(async () => {
  const pg = drizzle(new PGlite(), { schema });
  await migrate(pg, { migrationsFolder: "./drizzle" });
  db = pg as unknown as AnyDb;
  const [igreja] = await db.insert(schema.igrejas).values({ nome: "Teste" }).returning();
  admin = await usuario(igreja.id, "admin@x.com", "admin");
  lider = await usuario(igreja.id, "lider@x.com");
  outroLider = await usuario(igreja.id, "lider2@x.com");
  voluntario = await usuario(igreja.id, "vol@x.com");
  minId = (await criarMinisterio(db, admin, "Louvor")).id;
  outroMinId = (await criarMinisterio(db, admin, "Mídia")).id;
  await definirLider(db, admin, minId, lider.id, true);
  await definirLider(db, admin, outroMinId, outroLider.id, true);
});

describe("convite", () => {
  it("recusa token expirado e aceita o válido", async () => {
    const t0 = new Date("2026-01-01T10:00:00Z");
    const token = await gerarConvite(db, lider, minId, t0);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(await conviteValido(db, token, new Date(t0.getTime() + VALIDADE_CONVITE_MS - 1000))).not.toBeNull();
    const depois = new Date(t0.getTime() + VALIDADE_CONVITE_MS + 1000);
    expect(await conviteValido(db, token, depois)).toBeNull();
    expect(await aceitarConvite(db, voluntario, token, depois)).toEqual({ ok: false, motivo: "invalido" });
    const r = await cadastrarPorConvite(db, token, { nome: "N", email: "n@x.com", senha: "senha-12345", consentimento: true }, depois);
    expect(r).toEqual({ ok: false, motivo: "invalido" });
  });

  it("cadastro por convite cria membro pendente; aprovação valida as funções", async () => {
    const token = await gerarConvite(db, lider, minId);
    const r = await cadastrarPorConvite(db, token, { nome: "Bia", email: "Bia@x.com", senha: "senha-12345", consentimento: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [membro] = await db
      .select()
      .from(schema.membrosMinisterio)
      .where(eq(schema.membrosMinisterio.usuarioId, r.usuario.id));
    expect(membro.status).toBe("pendente");

    await criarFuncao(db, lider, minId, "Vocal");
    await criarFuncao(db, outroLider, outroMinId, "Câmera");
    const [vocal] = await db.select().from(schema.funcoes).where(eq(schema.funcoes.nome, "Vocal"));
    const [camera] = await db.select().from(schema.funcoes).where(eq(schema.funcoes.nome, "Câmera"));

    await expect(decidirMembro(db, lider, membro.id, true, [camera.id])).rejects.toBeInstanceOf(ErroAcesso);
    await decidirMembro(db, lider, membro.id, true, [vocal.id]);
    const [depois] = await db.select().from(schema.membrosMinisterio).where(eq(schema.membrosMinisterio.id, membro.id));
    expect(depois.status).toBe("aprovado");
  });

  it("e-mail já cadastrado não duplica a conta", async () => {
    const token = await gerarConvite(db, lider, minId);
    const r = await cadastrarPorConvite(db, token, { nome: "X", email: "vol@x.com", senha: "senha-12345", consentimento: true });
    expect(r).toEqual({ ok: false, motivo: "email_em_uso" });
  });
});

describe("acesso negado", () => {
  it("voluntário não executa ação de líder nem de admin", async () => {
    await expect(gerarConvite(db, voluntario, minId)).rejects.toBeInstanceOf(ErroAcesso);
    await expect(criarFuncao(db, voluntario, minId, "Baixo")).rejects.toBeInstanceOf(ErroAcesso);
    await expect(criarMinisterio(db, voluntario, "Novo")).rejects.toBeInstanceOf(ErroAcesso);
    await expect(definirLider(db, voluntario, minId, voluntario.id, true)).rejects.toBeInstanceOf(ErroAcesso);
  });

  it("líder de outro ministério não mexe neste", async () => {
    await expect(gerarConvite(db, outroLider, minId)).rejects.toBeInstanceOf(ErroAcesso);
    const [m] = await db.select().from(schema.membrosMinisterio).where(eq(schema.membrosMinisterio.usuarioId, lider.id));
    await expect(definirSenhaTemporaria(db, outroLider, m.id, "temporaria-1")).rejects.toBeInstanceOf(ErroAcesso);
    await expect(decidirMembro(db, voluntario, m.id, false)).rejects.toBeInstanceOf(ErroAcesso);
  });
});

describe("senha temporária", () => {
  it("marca troca obrigatória e derruba as sessões", async () => {
    const token = await gerarConvite(db, lider, minId);
    const r = await cadastrarPorConvite(db, token, { nome: "Caio", email: "caio@x.com", senha: "senha-12345", consentimento: true });
    if (!r.ok) throw new Error("cadastro falhou");
    const [m] = await db.select().from(schema.membrosMinisterio).where(eq(schema.membrosMinisterio.usuarioId, r.usuario.id));
    // Vínculo ainda pendente: o líder não admin não define a senha.
    await expect(definirSenhaTemporaria(db, lider, m.id, "temporaria-1")).rejects.toBeInstanceOf(ErroAcesso);
    await decidirMembro(db, lider, m.id, true);
    await definirSenhaTemporaria(db, lider, m.id, "temporaria-1");
    const [u] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.id, r.usuario.id));
    expect(u.trocarSenha).toBe(true);
    expect(u.sessaoVersao).toBe(r.usuario.sessaoVersao + 1);
  });
});

describe("administradores", () => {
  /** Igreja própria: a contagem de admins não depende dos outros testes. */
  async function igrejaComAdmin(sufixo: string) {
    const [igreja] = await db.insert(schema.igrejas).values({ nome: sufixo }).returning();
    return { igrejaId: igreja.id, dono: await usuario(igreja.id, `dono-${sufixo}@x.com`, "admin") };
  }

  async function semSenha(igrejaId: number, nome: string) {
    const [u] = await db.insert(schema.usuarios).values({ igrejaId, nome }).returning();
    return { id: u.id, igrejaId, papelGlobal: "voluntario" } as Ator;
  }

  const ler = async (id: number) => (await db.select().from(schema.usuarios).where(eq(schema.usuarios.id, id)))[0];

  it("só admin promove e rebaixa; usuário de outra igreja não é alcançado", async () => {
    const { igrejaId, dono } = await igrejaComAdmin("a");
    const alvo = await semSenha(igrejaId, "Alvo");
    await expect(definirAdmin(db, voluntario, alvo.id, true)).rejects.toBeInstanceOf(ErroAcesso);
    await expect(definirAdmin(db, lider, alvo.id, true)).rejects.toBeInstanceOf(ErroAcesso);
    await expect(definirAdmin(db, dono, voluntario.id, true)).rejects.toBeInstanceOf(ErroAcesso);
    expect((await ler(alvo.id)).papelGlobal).toBe("voluntario");
  });

  it("promovido sem senha é levado à tela de definir acesso e define e-mail e senha", async () => {
    const { igrejaId, dono } = await igrejaComAdmin("b");
    const alvo = await semSenha(igrejaId, "Sem acesso");
    await definirAdmin(db, dono, alvo.id, true);
    const promovido = await ler(alvo.id);
    expect(promovido).toMatchObject({ papelGlobal: "admin", trocarSenha: true });
    expect(precisaDefinirAcesso(promovido)).toBe(true);

    expect(await definirAcessoAdmin(db, alvo.id, { email: "x", senha: "senha-12345" })).toEqual({ ok: false, motivo: "email_invalido" });
    expect(await definirAcessoAdmin(db, alvo.id, { email: "novo-b@x.com", senha: "curta" })).toEqual({ ok: false, motivo: "senha_curta" });
    expect(await definirAcessoAdmin(db, alvo.id, { email: "dono-b@x.com", senha: "senha-12345" })).toEqual({ ok: false, motivo: "email_em_uso" });

    const r = await definirAcessoAdmin(db, alvo.id, { email: "Novo-B@x.com", senha: "senha-12345" });
    expect(r).toEqual({ ok: true, sessaoVersao: promovido.sessaoVersao + 1 });
    const pronto = await ler(alvo.id);
    expect(pronto).toMatchObject({ email: "novo-b@x.com", trocarSenha: false });
    expect(precisaDefinirAcesso(pronto)).toBe(false);
  });

  it("definir acesso de admin é só para admin", async () => {
    await expect(definirAcessoAdmin(db, voluntario.id, { email: "v2@x.com", senha: "senha-12345" })).rejects.toBeInstanceOf(ErroAcesso);
  });

  it("promovido que já tem e-mail e senha não passa pela tela", async () => {
    const { igrejaId, dono } = await igrejaComAdmin("c");
    const alvo = await usuario(igrejaId, "com-senha@x.com");
    await definirAdmin(db, dono, alvo.id, true);
    const u = await ler(alvo.id);
    expect(u.trocarSenha).toBe(false);
    expect(precisaDefinirAcesso(u)).toBe(false);
  });

  it("admin sem e-mail ou senha precisa definir acesso mesmo sem a flag", () => {
    const base = { papelGlobal: "admin" as const, trocarSenha: false };
    expect(precisaDefinirAcesso({ ...base, email: null, senhaHash: null })).toBe(true);
    expect(precisaDefinirAcesso({ ...base, email: "a@x.com", senhaHash: null })).toBe(true);
    expect(precisaDefinirAcesso({ ...base, email: "a@x.com", senhaHash: "h" })).toBe(false);
    expect(precisaDefinirAcesso({ ...base, papelGlobal: "voluntario", email: null, senhaHash: null })).toBe(false);
  });

  it("não tira o último admin, nem por ele mesmo; com outro admin, rebaixa", async () => {
    const { igrejaId, dono } = await igrejaComAdmin("d");
    await expect(definirAdmin(db, dono, dono.id, false)).rejects.toBeInstanceOf(ErroUltimoAdmin);
    const outro = await usuario(igrejaId, "outro-d@x.com");
    await definirAdmin(db, dono, outro.id, true);
    await definirAdmin(db, dono, dono.id, false);
    expect((await ler(dono.id)).papelGlobal).toBe("voluntario");
    const outroAdmin = { ...outro, papelGlobal: "admin" } as Ator;
    await expect(definirAdmin(db, outroAdmin, outro.id, false)).rejects.toBeInstanceOf(ErroUltimoAdmin);
  });

  it("admin anonimizado não conta como outro admin", async () => {
    const { igrejaId, dono } = await igrejaComAdmin("e");
    const outro = await usuario(igrejaId, "anon-e@x.com", "admin");
    await db.update(schema.usuarios).set({ anonimizadoEm: new Date() }).where(eq(schema.usuarios.id, outro.id));
    await expect(definirAdmin(db, dono, dono.id, false)).rejects.toBeInstanceOf(ErroUltimoAdmin);
  });

  it("rebaixado sem senha sai da tela de definir acesso", async () => {
    const { igrejaId, dono } = await igrejaComAdmin("f");
    const alvo = await semSenha(igrejaId, "Volta");
    await definirAdmin(db, dono, alvo.id, true);
    await definirAdmin(db, dono, alvo.id, false);
    const u = await ler(alvo.id);
    expect(u).toMatchObject({ papelGlobal: "voluntario", trocarSenha: false });
    expect(precisaDefinirAcesso(u)).toBe(false);
  });

  it("líder não define senha temporária de admin; outro admin define", async () => {
    const alvo = await usuario(admin.igrejaId, "admin-membro@x.com", "admin");
    await definirLider(db, admin, minId, alvo.id, true);
    const [m] = await db.select().from(schema.membrosMinisterio).where(eq(schema.membrosMinisterio.usuarioId, alvo.id));
    await expect(definirSenhaTemporaria(db, lider, m.id, "temporaria-1")).rejects.toBeInstanceOf(ErroAcesso);
    await definirSenhaTemporaria(db, admin, m.id, "temporaria-1");
    expect((await ler(alvo.id)).trocarSenha).toBe(true);
  });

  it("líder não admin não define senha temporária de membro que lidera outro ministério; admin define", async () => {
    const alvo = await usuario(admin.igrejaId, "lidera-midia@x.com");
    await definirLider(db, admin, outroMinId, alvo.id, true);
    await definirLider(db, admin, minId, alvo.id, false);
    const [m] = await db
      .select()
      .from(schema.membrosMinisterio)
      .where(and(eq(schema.membrosMinisterio.usuarioId, alvo.id), eq(schema.membrosMinisterio.ministerioId, minId)));
    await expect(definirSenhaTemporaria(db, lider, m.id, "temporaria-1")).rejects.toBeInstanceOf(ErroAcesso);
    expect((await ler(alvo.id)).trocarSenha).toBe(false);
    await definirSenhaTemporaria(db, admin, m.id, "temporaria-1");
    expect((await ler(alvo.id)).trocarSenha).toBe(true);
  });
});

describe("incluir pessoa já cadastrada", () => {
  let igrejaId: number;
  let adm: Ator;
  let lid: Ator;
  let a: number;
  let b: number;
  let c: number;

  const nomeUsuario = (id: number) => db.select().from(schema.usuarios).where(eq(schema.usuarios.id, id)).then((r) => r[0]);
  async function pessoa(nome: string, papelGlobal: Ator["papelGlobal"] = "voluntario", igreja = igrejaId) {
    const [u] = await db
      .insert(schema.usuarios)
      .values({ igrejaId: igreja, nome, email: `${nome.replace(/\s/g, "").toLowerCase()}@inc.com`, papelGlobal })
      .returning();
    return { id: u.id, igrejaId: igreja, papelGlobal } as Ator;
  }
  const vinculos = (usuarioId: number, ministerioId: number) =>
    db
      .select()
      .from(schema.membrosMinisterio)
      .where(and(eq(schema.membrosMinisterio.usuarioId, usuarioId), eq(schema.membrosMinisterio.ministerioId, ministerioId)));

  beforeAll(async () => {
    const [ig] = await db.insert(schema.igrejas).values({ nome: "Incluir" }).returning();
    igrejaId = ig.id;
    adm = await pessoa("Admin Inc", "admin");
    lid = await pessoa("Lider Inc");
    a = (await criarMinisterio(db, adm, "A Inc")).id;
    b = (await criarMinisterio(db, adm, "B Inc")).id;
    c = (await criarMinisterio(db, adm, "C Inc")).id;
    await definirLider(db, adm, a, lid.id, true);
  });

  it("admin inclui voluntário que serve em outro ministério; a lista mostra onde ele já serve", async () => {
    const v = await pessoa("Zeca Inc");
    await definirLider(db, adm, b, v.id, false);
    const antes = await pessoasParaIncluir(db, adm, a);
    expect(antes.find((p) => p.usuarioId === v.id)).toEqual({ usuarioId: v.id, nome: "Zeca Inc", ministerios: ["B Inc"] });
    await incluirPessoaNoMinisterio(db, adm, a, v.id, "voluntario");
    expect(await vinculos(v.id, a)).toMatchObject([{ papel: "voluntario", status: "aprovado" }]);
    expect((await pessoasParaIncluir(db, adm, a)).some((p) => p.usuarioId === v.id)).toBe(false);
  });

  it("líder não-admin não lista nem inclui, nem como voluntário; admin inclui como líder", async () => {
    const v = await pessoa("Ana Inc");
    await expect(pessoasParaIncluir(db, lid, a)).rejects.toBeInstanceOf(ErroAcesso);
    await expect(incluirPessoaNoMinisterio(db, lid, a, v.id, "voluntario")).rejects.toBeInstanceOf(ErroAcesso);
    await expect(incluirPessoaNoMinisterio(db, lid, a, v.id, "lider")).rejects.toBeInstanceOf(ErroAcesso);
    expect(await vinculos(v.id, a)).toHaveLength(0);
    await incluirPessoaNoMinisterio(db, adm, a, v.id, "lider");
    expect(await vinculos(v.id, a)).toMatchObject([{ papel: "lider", status: "aprovado" }]);
  });

  it("líder de outro ministério e voluntário são recusados", async () => {
    const v = await pessoa("Beto Inc");
    const outro = await pessoa("Outro Lider Inc");
    await definirLider(db, adm, b, outro.id, true);
    await expect(incluirPessoaNoMinisterio(db, outro, a, v.id, "voluntario")).rejects.toBeInstanceOf(ErroAcesso);
    await expect(pessoasParaIncluir(db, outro, a)).rejects.toBeInstanceOf(ErroAcesso);
    await expect(pessoasParaIncluir(db, v, a)).rejects.toBeInstanceOf(ErroAcesso);
  });

  it("pessoa de outra igreja fica fora da lista e é recusada", async () => {
    const [ig2] = await db.insert(schema.igrejas).values({ nome: "Outra Inc" }).returning();
    const fora = await pessoa("Fora Inc", "voluntario", ig2.id);
    expect((await pessoasParaIncluir(db, adm, a)).some((p) => p.usuarioId === fora.id)).toBe(false);
    await expect(incluirPessoaNoMinisterio(db, adm, a, fora.id, "voluntario")).rejects.toBeInstanceOf(ErroAcesso);
  });

  it("pessoa anonimizada não aparece e é recusada", async () => {
    const v = await pessoa("Anon Inc");
    await db.update(schema.usuarios).set({ anonimizadoEm: new Date() }).where(eq(schema.usuarios.id, v.id));
    expect((await pessoasParaIncluir(db, adm, a)).some((p) => p.usuarioId === v.id)).toBe(false);
    await expect(incluirPessoaNoMinisterio(db, adm, a, v.id, "voluntario")).rejects.toBeInstanceOf(ErroAcesso);
  });

  it("vínculo pendente vira aprovado; repetir não duplica", async () => {
    const v = await pessoa("Pendente Inc");
    await db.insert(schema.membrosMinisterio).values({ igrejaId, usuarioId: v.id, ministerioId: a, papel: "voluntario", status: "pendente" });
    expect((await pessoasParaIncluir(db, adm, a)).some((p) => p.usuarioId === v.id)).toBe(true);
    await incluirPessoaNoMinisterio(db, adm, a, v.id, "voluntario");
    await incluirPessoaNoMinisterio(db, adm, a, v.id, "voluntario");
    expect(await vinculos(v.id, a)).toMatchObject([{ papel: "voluntario", status: "aprovado" }]);
  });

  it("líder existente não é rebaixado ao incluir como voluntário", async () => {
    const l = await pessoa("Lider Fixo Inc");
    await definirLider(db, adm, a, l.id, true);
    await incluirPessoaNoMinisterio(db, adm, a, l.id, "voluntario");
    expect(await vinculos(l.id, a)).toMatchObject([{ papel: "lider", status: "aprovado" }]);
  });

  it("ministério arquivado recusa até o admin", async () => {
    const v = await pessoa("Arq Inc");
    await arquivarMinisterio(db, adm, c, true);
    await expect(incluirPessoaNoMinisterio(db, adm, c, v.id, "voluntario")).rejects.toBeInstanceOf(ErroAcesso);
    await expect(pessoasParaIncluir(db, adm, c)).rejects.toBeInstanceOf(ErroAcesso);
  });

  it("ministerios ignora arquivados e pendentes; lista vem ordenada por nome", async () => {
    const m = await pessoa("Aaa Mix Inc");
    await definirLider(db, adm, b, m.id, false);
    await definirLider(db, adm, c, m.id, false);
    await db.insert(schema.membrosMinisterio).values({ igrejaId, usuarioId: m.id, ministerioId: (await criarMinisterio(db, adm, "D Inc")).id, papel: "voluntario", status: "pendente" });
    const lista = await pessoasParaIncluir(db, adm, a);
    expect(lista.find((p) => p.usuarioId === m.id)?.ministerios).toEqual(["B Inc"]);
    const nomes = lista.map((p) => p.nome);
    expect(nomes).toEqual([...nomes].sort((x, y) => x.localeCompare(y)));
    expect(nomes[0]).toBe("Aaa Mix Inc");
  });

  it("admin inclui outro admin como voluntário sem mudar o papel global", async () => {
    const alvo = await pessoa("Admin Alvo Inc", "admin");
    await incluirPessoaNoMinisterio(db, adm, a, alvo.id, "voluntario");
    expect(await vinculos(alvo.id, a)).toMatchObject([{ papel: "voluntario", status: "aprovado" }]);
    expect((await nomeUsuario(alvo.id)).papelGlobal).toBe("admin");
  });
});
