import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import * as t from "@/db/schema";
import { SENHA_MINIMA, hashSenha, normalizarEmail, temPapel, type AnyDb } from "@/lib/auth-core";
import { TERMOS_VERSAO } from "@/lib/lgpd/termos";

export const VALIDADE_CONVITE_MS = 14 * 24 * 60 * 60 * 1000;

export interface Ator {
  id: number;
  igrejaId: number;
  papelGlobal: "admin" | "lider" | "voluntario";
}

export class ErroAcesso extends Error {
  constructor(msg = "Acesso negado") {
    super(msg);
  }
}

/** Tirar este admin deixaria a igreja sem nenhum. */
export class ErroUltimoAdmin extends Error {
  constructor() {
    super("A igreja precisa de ao menos um administrador");
  }
}

async function exigirAdmin(db: AnyDb, ator: Ator) {
  if (!(await temPapel(db, ator, "admin"))) throw new ErroAcesso();
}

async function exigirLider(db: AnyDb, ator: Ator, ministerioId: number) {
  const ministerio = await ministerioDaIgreja(db, ator.igrejaId, ministerioId);
  if (!ministerio || !(await temPapel(db, ator, "lider", ministerioId))) throw new ErroAcesso();
  return ministerio;
}

export async function ministerioDaIgreja(db: AnyDb, igrejaId: number, id: number) {
  const [m] = await db
    .select()
    .from(t.ministerios)
    .where(and(eq(t.ministerios.id, id), eq(t.ministerios.igrejaId, igrejaId)))
    .limit(1);
  return m ?? null;
}

// ---- ministérios (admin) ----

export async function criarMinisterio(db: AnyDb, ator: Ator, nome: string, descricao?: string) {
  await exigirAdmin(db, ator);
  const [m] = await db
    .insert(t.ministerios)
    .values({ igrejaId: ator.igrejaId, nome, descricao: descricao || null })
    .returning();
  return m;
}

export async function editarMinisterio(
  db: AnyDb,
  ator: Ator,
  id: number,
  dados: { nome: string; descricao?: string },
) {
  await exigirAdmin(db, ator);
  await db
    .update(t.ministerios)
    .set({ nome: dados.nome, descricao: dados.descricao || null })
    .where(and(eq(t.ministerios.id, id), eq(t.ministerios.igrejaId, ator.igrejaId)));
}

export async function arquivarMinisterio(db: AnyDb, ator: Ator, id: number, arquivar: boolean) {
  await exigirAdmin(db, ator);
  await db
    .update(t.ministerios)
    .set({ arquivadoEm: arquivar ? new Date() : null })
    .where(and(eq(t.ministerios.id, id), eq(t.ministerios.igrejaId, ator.igrejaId)));
}

/** Admin define (ou remove) o líder de um ministério. O usuário precisa ser da mesma igreja. */
export async function definirLider(
  db: AnyDb,
  ator: Ator,
  ministerioId: number,
  usuarioId: number,
  lider: boolean,
) {
  await exigirAdmin(db, ator);
  if (!(await ministerioDaIgreja(db, ator.igrejaId, ministerioId))) throw new ErroAcesso();
  const [u] = await db
    .select({ id: t.usuarios.id })
    .from(t.usuarios)
    .where(and(eq(t.usuarios.id, usuarioId), eq(t.usuarios.igrejaId, ator.igrejaId)))
    .limit(1);
  if (!u) throw new ErroAcesso();
  await vincularAprovado(db, ator.igrejaId, ministerioId, usuarioId, lider ? "lider" : "voluntario", { rebaixar: true });
}

/** `rebaixar: false` mantém o líder que já existe, mesmo quando o pedido é de voluntário. */
async function vincularAprovado(
  db: AnyDb,
  igrejaId: number,
  ministerioId: number,
  usuarioId: number,
  papel: "lider" | "voluntario",
  { rebaixar }: { rebaixar: boolean },
) {
  await db
    .insert(t.membrosMinisterio)
    .values({ igrejaId, usuarioId, ministerioId, papel, status: "aprovado" })
    .onConflictDoUpdate({
      target: [t.membrosMinisterio.usuarioId, t.membrosMinisterio.ministerioId],
      set: {
        papel: rebaixar
          ? papel
          : sql`CASE WHEN ${t.membrosMinisterio.papel} = 'lider' THEN 'lider' ELSE excluded.papel END`,
        status: "aprovado",
      },
    });
}

/**
 * O alvo lidera algum ministério: papel global de líder ou admin, ou vínculo aprovado de líder em ministério não arquivado.
 * Conta assim fica fora do alcance do link de membro e da senha temporária dados por líder não admin.
 */
export async function alvoLideraAlgo(db: AnyDb, igrejaId: number, usuarioId: number): Promise<boolean> {
  const [u] = await db
    .select({ papelGlobal: t.usuarios.papelGlobal })
    .from(t.usuarios)
    .where(and(eq(t.usuarios.id, usuarioId), eq(t.usuarios.igrejaId, igrejaId)))
    .limit(1);
  if (!u) return false;
  if (u.papelGlobal !== "voluntario") return true;
  const [vinculo] = await db
    .select({ id: t.membrosMinisterio.id })
    .from(t.membrosMinisterio)
    .innerJoin(t.ministerios, eq(t.ministerios.id, t.membrosMinisterio.ministerioId))
    .where(
      and(
        eq(t.membrosMinisterio.usuarioId, usuarioId),
        eq(t.membrosMinisterio.igrejaId, igrejaId),
        eq(t.membrosMinisterio.papel, "lider"),
        eq(t.membrosMinisterio.status, "aprovado"),
        isNull(t.ministerios.arquivadoEm),
      ),
    )
    .limit(1);
  return Boolean(vinculo);
}

/** O usuário tem vínculo aprovado no ministério, na mesma igreja. */
export async function membroAprovado(db: AnyDb, igrejaId: number, ministerioId: number, usuarioId: number) {
  const [m] = await db
    .select({ id: t.membrosMinisterio.id })
    .from(t.membrosMinisterio)
    .where(
      and(
        eq(t.membrosMinisterio.usuarioId, usuarioId),
        eq(t.membrosMinisterio.ministerioId, ministerioId),
        eq(t.membrosMinisterio.igrejaId, igrejaId),
        eq(t.membrosMinisterio.status, "aprovado"),
      ),
    )
    .limit(1);
  return Boolean(m);
}

/** Líder exige ministério ativo: o admin passa em `exigirLider` mesmo com o ministério arquivado. */
async function exigirLiderAtivo(db: AnyDb, ator: Ator, ministerioId: number) {
  const ministerio = await exigirLider(db, ator, ministerioId);
  if (ministerio.arquivadoEm) throw new ErroAcesso();
}

/**
 * Pessoas da igreja que ainda não estão aprovadas no ministério, com os ministérios em que já servem. Só admin:
 * a lista expõe a igreja inteira, e incluir sem aceite abriria a conta da pessoa ao link de membro do líder.
 */
export async function pessoasParaIncluir(db: AnyDb, ator: Ator, ministerioId: number) {
  if (ator.papelGlobal !== "admin") throw new ErroAcesso();
  await exigirLiderAtivo(db, ator, ministerioId);
  const jaNeste = db
    .select({ id: t.membrosMinisterio.usuarioId })
    .from(t.membrosMinisterio)
    .where(and(eq(t.membrosMinisterio.ministerioId, ministerioId), eq(t.membrosMinisterio.status, "aprovado")));
  const pessoas = await db
    .select({ usuarioId: t.usuarios.id, nome: t.usuarios.nome })
    .from(t.usuarios)
    .where(
      and(eq(t.usuarios.igrejaId, ator.igrejaId), isNull(t.usuarios.anonimizadoEm), notInArray(t.usuarios.id, jaNeste)),
    )
    .orderBy(asc(t.usuarios.nome), asc(t.usuarios.id));
  if (!pessoas.length) return [];
  const vinculos = await db
    .select({ usuarioId: t.membrosMinisterio.usuarioId, nome: t.ministerios.nome })
    .from(t.membrosMinisterio)
    .innerJoin(t.ministerios, eq(t.ministerios.id, t.membrosMinisterio.ministerioId))
    .where(
      and(
        eq(t.membrosMinisterio.igrejaId, ator.igrejaId),
        eq(t.membrosMinisterio.status, "aprovado"),
        isNull(t.ministerios.arquivadoEm),
        inArray(t.membrosMinisterio.usuarioId, pessoas.map((p) => p.usuarioId)),
      ),
    )
    .orderBy(asc(t.ministerios.nome));
  return pessoas.map((p) => ({
    ...p,
    ministerios: vinculos.filter((v) => v.usuarioId === p.usuarioId).map((v) => v.nome),
  }));
}

/** Admin inclui no ministério uma pessoa já cadastrada, sem convite. O líder não admin usa o convite. */
export async function incluirPessoaNoMinisterio(
  db: AnyDb,
  ator: Ator,
  ministerioId: number,
  usuarioId: number,
  papel: "voluntario" | "lider",
) {
  if (ator.papelGlobal !== "admin") throw new ErroAcesso();
  await exigirLiderAtivo(db, ator, ministerioId);
  const [u] = await db
    .select({ id: t.usuarios.id })
    .from(t.usuarios)
    .where(
      and(eq(t.usuarios.id, usuarioId), eq(t.usuarios.igrejaId, ator.igrejaId), isNull(t.usuarios.anonimizadoEm)),
    )
    .limit(1);
  if (!u) throw new ErroAcesso();
  await vincularAprovado(db, ator.igrejaId, ministerioId, usuarioId, papel, { rebaixar: false });
}

// ---- administradores ----

interface ContaDeAcesso {
  papelGlobal: Ator["papelGlobal"];
  email: string | null;
  senhaHash: string | null;
  trocarSenha: boolean;
}

/** Admin sem e-mail ou senha não tem como recuperar o acesso se perder o aparelho. */
export function faltaAcessoDeAdmin(u: Omit<ContaDeAcesso, "trocarSenha">): boolean {
  return u.papelGlobal === "admin" && (!u.email || !u.senhaHash);
}

/** A pessoa precisa passar pela tela de definir acesso antes de usar o app. */
export function precisaDefinirAcesso(u: ContaDeAcesso): boolean {
  return u.trocarSenha || faltaAcessoDeAdmin(u);
}

export type FalhaCredenciais = { ok: false; motivo: "email_invalido" | "email_em_uso" | "senha_curta" };

/** Confere e-mail (único na igreja, salvo o do próprio `usuarioId`) e senha; devolve o e-mail normalizado e o hash. */
export async function credenciaisDeAdmin(
  db: AnyDb,
  igrejaId: number,
  dados: { email?: string; senha?: string },
  usuarioId?: number,
): Promise<{ ok: true; email: string; senhaHash: string } | FalhaCredenciais> {
  const email = normalizarEmail(dados.email ?? "");
  if (!z.string().email().max(254).safeParse(email).success) return { ok: false, motivo: "email_invalido" };
  const senha = dados.senha ?? "";
  if (senha.length < SENHA_MINIMA || senha.length > 200) return { ok: false, motivo: "senha_curta" };
  const [existe] = await db
    .select({ id: t.usuarios.id })
    .from(t.usuarios)
    .where(and(eq(t.usuarios.igrejaId, igrejaId), eq(t.usuarios.email, email)))
    .limit(1);
  if (existe && existe.id !== usuarioId) return { ok: false, motivo: "email_em_uso" };
  return { ok: true, email, senhaHash: await hashSenha(senha) };
}

/**
 * Admin promove ou rebaixa outro admin. Promovido sem e-mail ou senha cai na tela de definir acesso.
 * A trava nas linhas dos admins impede que dois rebaixamentos simultâneos deixem a igreja sem nenhum.
 */
export async function definirAdmin(db: AnyDb, ator: Ator, usuarioId: number, admin: boolean) {
  await exigirAdmin(db, ator);
  await db.transaction(async (tx) => {
    const banco = tx as unknown as AnyDb;
    const [u] = await banco
      .select({ papelGlobal: t.usuarios.papelGlobal, email: t.usuarios.email, senhaHash: t.usuarios.senhaHash })
      .from(t.usuarios)
      .where(and(eq(t.usuarios.id, usuarioId), eq(t.usuarios.igrejaId, ator.igrejaId), isNull(t.usuarios.anonimizadoEm)))
      .limit(1);
    if (!u) throw new ErroAcesso();
    if ((u.papelGlobal === "admin") === admin) return;

    if (admin) {
      await banco
        .update(t.usuarios)
        .set({ papelGlobal: "admin", ...(faltaAcessoDeAdmin({ ...u, papelGlobal: "admin" }) ? { trocarSenha: true } : {}) })
        .where(eq(t.usuarios.id, usuarioId));
      // Link ainda não usado registraria aparelho sem aprovação de outro admin.
      await banco
        .update(t.convitesPessoais)
        .set({ revogadoEm: new Date() })
        .where(
          and(
            eq(t.convitesPessoais.usuarioId, usuarioId),
            isNull(t.convitesPessoais.usadoEm),
            isNull(t.convitesPessoais.revogadoEm),
          ),
        );
      return;
    }

    const admins = await banco
      .select({ id: t.usuarios.id })
      .from(t.usuarios)
      .where(
        and(
          eq(t.usuarios.igrejaId, ator.igrejaId),
          eq(t.usuarios.papelGlobal, "admin"),
          isNull(t.usuarios.anonimizadoEm),
        ),
      )
      .for("update");
    if (!admins.some((a) => a.id !== usuarioId)) throw new ErroUltimoAdmin();
    await banco
      .update(t.usuarios)
      .set({ papelGlobal: "voluntario", ...(u.senhaHash ? {} : { trocarSenha: false }) })
      .where(eq(t.usuarios.id, usuarioId));
  });
}

/** O próprio admin define e-mail e senha: limpa a flag e devolve a nova versão da sessão. */
export async function definirAcessoAdmin(
  db: AnyDb,
  usuarioId: number,
  dados: { email?: string; senha?: string },
): Promise<{ ok: true; sessaoVersao: number } | FalhaCredenciais> {
  const [u] = await db
    .select({ igrejaId: t.usuarios.igrejaId, papelGlobal: t.usuarios.papelGlobal })
    .from(t.usuarios)
    .where(eq(t.usuarios.id, usuarioId))
    .limit(1);
  if (u?.papelGlobal !== "admin") throw new ErroAcesso();
  const credenciais = await credenciaisDeAdmin(db, u.igrejaId, dados, usuarioId);
  if (!credenciais.ok) return credenciais;
  const [novo] = await db
    .update(t.usuarios)
    .set({
      email: credenciais.email,
      senhaHash: credenciais.senhaHash,
      trocarSenha: false,
      sessaoVersao: sql`${t.usuarios.sessaoVersao} + 1`,
    })
    .where(eq(t.usuarios.id, usuarioId))
    .returning({ sessaoVersao: t.usuarios.sessaoVersao });
  return { ok: true, sessaoVersao: novo.sessaoVersao };
}

// ---- funções (líder) ----

export async function criarFuncao(db: AnyDb, ator: Ator, ministerioId: number, nome: string) {
  await exigirLider(db, ator, ministerioId);
  await db.insert(t.funcoes).values({ igrejaId: ator.igrejaId, ministerioId, nome });
}

async function funcaoDoLider(db: AnyDb, ator: Ator, id: number) {
  const [f] = await db
    .select()
    .from(t.funcoes)
    .where(and(eq(t.funcoes.id, id), eq(t.funcoes.igrejaId, ator.igrejaId)))
    .limit(1);
  if (!f) throw new ErroAcesso();
  await exigirLider(db, ator, f.ministerioId);
  return f;
}

export async function renomearFuncao(db: AnyDb, ator: Ator, id: number, nome: string) {
  await funcaoDoLider(db, ator, id);
  await db.update(t.funcoes).set({ nome }).where(eq(t.funcoes.id, id));
}

export async function excluirFuncao(db: AnyDb, ator: Ator, id: number) {
  await funcaoDoLider(db, ator, id);
  await db.delete(t.membroFuncoes).where(eq(t.membroFuncoes.funcaoId, id));
  await db.delete(t.funcoes).where(eq(t.funcoes.id, id));
}

// ---- convite ----

export function novoToken(): string {
  return randomBytes(32).toString("hex");
}

export async function gerarConvite(
  db: AnyDb,
  ator: Ator,
  ministerioId: number,
  agora: Date = new Date(),
) {
  await exigirLider(db, ator, ministerioId);
  const token = novoToken();
  await db.insert(t.convites).values({
    igrejaId: ator.igrejaId,
    ministerioId,
    token,
    expiraEm: new Date(agora.getTime() + VALIDADE_CONVITE_MS),
  });
  return token;
}

/** Convite válido (existe e não expirou) com o nome do ministério; senão null. */
export async function conviteValido(db: AnyDb, token: string, agora: Date = new Date()) {
  const [c] = await db
    .select({
      igrejaId: t.convites.igrejaId,
      ministerioId: t.convites.ministerioId,
      ministerio: t.ministerios.nome,
    })
    .from(t.convites)
    .innerJoin(t.ministerios, eq(t.ministerios.id, t.convites.ministerioId))
    .where(
      and(
        eq(t.convites.token, token),
        gt(t.convites.expiraEm, agora),
        isNull(t.ministerios.arquivadoEm),
      ),
    )
    .limit(1);
  return c ?? null;
}

export type ResultadoConvite = { ok: true } | { ok: false; motivo: "invalido" | "email_em_uso" | "sem_consentimento" };

async function entrarNoMinisterio(db: AnyDb, igrejaId: number, ministerioId: number, usuarioId: number) {
  await db
    .insert(t.membrosMinisterio)
    .values({ igrejaId, usuarioId, ministerioId, papel: "voluntario", status: "pendente" })
    .onConflictDoNothing();
}

/** Usuário já logado aceita o convite: vira membro pendente (sem rebaixar quem já é membro). */
export async function aceitarConvite(
  db: AnyDb,
  usuario: Ator,
  token: string,
  agora: Date = new Date(),
): Promise<ResultadoConvite> {
  const c = await conviteValido(db, token, agora);
  if (!c || c.igrejaId !== usuario.igrejaId) return { ok: false, motivo: "invalido" };
  await entrarNoMinisterio(db, c.igrejaId, c.ministerioId, usuario.id);
  return { ok: true };
}

/**
 * Quem não tem conta cria uma e já entra como pendente. Devolve o usuário criado.
 * Sem o consentimento destacado (LGPD art. 11 I) o cadastro é recusado.
 */
export async function cadastrarPorConvite(
  db: AnyDb,
  token: string,
  dados: { nome: string; email: string; telefone?: string; senha: string; consentimento: boolean },
  agora: Date = new Date(),
) {
  if (dados.senha.length < SENHA_MINIMA) throw new Error("Senha curta demais");
  if (!dados.consentimento) return { ok: false as const, motivo: "sem_consentimento" as const };
  const c = await conviteValido(db, token, agora);
  if (!c) return { ok: false as const, motivo: "invalido" as const };
  const email = normalizarEmail(dados.email);
  const [existe] = await db
    .select({ id: t.usuarios.id })
    .from(t.usuarios)
    .where(and(eq(t.usuarios.igrejaId, c.igrejaId), eq(t.usuarios.email, email)))
    .limit(1);
  if (existe) return { ok: false as const, motivo: "email_em_uso" as const };
  const senhaHash = await hashSenha(dados.senha);
  const usuario = await db.transaction(async (tx) => {
    const [novo] = await tx
      .insert(t.usuarios)
      .values({
        igrejaId: c.igrejaId,
        nome: dados.nome,
        email,
        telefone: dados.telefone || null,
        senhaHash,
        consentimentoEm: agora,
        termosVersao: TERMOS_VERSAO,
      })
      .returning();
    await entrarNoMinisterio(tx as unknown as AnyDb, c.igrejaId, c.ministerioId, novo.id);
    return novo;
  });
  return { ok: true as const, usuario };
}

// ---- membros (líder) ----

async function membroDoLider(db: AnyDb, ator: Ator, membroId: number) {
  const [m] = await db
    .select()
    .from(t.membrosMinisterio)
    .where(and(eq(t.membrosMinisterio.id, membroId), eq(t.membrosMinisterio.igrejaId, ator.igrejaId)))
    .limit(1);
  if (!m) throw new ErroAcesso();
  await exigirLider(db, ator, m.ministerioId);
  return m;
}

/** Aprova (com as funções marcadas) ou recusa (remove o pedido). */
export async function decidirMembro(
  db: AnyDb,
  ator: Ator,
  membroId: number,
  aprovar: boolean,
  funcaoIds: number[] = [],
) {
  const m = await membroDoLider(db, ator, membroId);
  if (!aprovar) {
    await db.delete(t.membroFuncoes).where(eq(t.membroFuncoes.membroId, m.id));
    await db.delete(t.membrosMinisterio).where(eq(t.membrosMinisterio.id, m.id));
    return;
  }
  await definirFuncoesDoMembro(db, ator, m.id, funcaoIds);
  await db
    .update(t.membrosMinisterio)
    .set({ status: "aprovado" })
    .where(eq(t.membrosMinisterio.id, m.id));
}

/** Só aceita funções do mesmo ministério do membro (valida o perfil). */
export async function definirFuncoesDoMembro(
  db: AnyDb,
  ator: Ator,
  membroId: number,
  funcaoIds: number[],
) {
  const m = await membroDoLider(db, ator, membroId);
  const ids = [...new Set(funcaoIds)];
  if (ids.length) {
    const validas = await db
      .select({ id: t.funcoes.id })
      .from(t.funcoes)
      .where(and(inArray(t.funcoes.id, ids), eq(t.funcoes.ministerioId, m.ministerioId)));
    if (validas.length !== ids.length) throw new ErroAcesso("Função de outro ministério");
  }
  await db.delete(t.membroFuncoes).where(eq(t.membroFuncoes.membroId, m.id));
  if (ids.length) {
    await db
      .insert(t.membroFuncoes)
      .values(ids.map((funcaoId) => ({ igrejaId: ator.igrejaId, membroId: m.id, funcaoId })));
  }
}

/** Líder define senha temporária; o membro troca no próximo acesso e as sessões abertas caem. */
export async function definirSenhaTemporaria(
  db: AnyDb,
  ator: Ator,
  membroId: number,
  senha: string,
) {
  if (senha.length < SENHA_MINIMA) throw new Error("Senha curta demais");
  const m = await membroDoLider(db, ator, membroId);
  const [alvo] = await db
    .select({ papelGlobal: t.usuarios.papelGlobal })
    .from(t.usuarios)
    .where(eq(t.usuarios.id, m.usuarioId))
    .limit(1);
  // Com a senha temporária, o líder entraria na conta do admin ou de outro líder.
  if (alvo?.papelGlobal === "admin" && ator.papelGlobal !== "admin") throw new ErroAcesso();
  if (ator.papelGlobal !== "admin" && (m.status !== "aprovado" || (await alvoLideraAlgo(db, ator.igrejaId, m.usuarioId)))) {
    throw new ErroAcesso();
  }
  await db
    .update(t.usuarios)
    .set({
      senhaHash: await hashSenha(senha),
      trocarSenha: true,
      sessaoVersao: sql`${t.usuarios.sessaoVersao} + 1`,
    })
    .where(and(eq(t.usuarios.id, m.usuarioId), eq(t.usuarios.igrejaId, ator.igrejaId)));
}

/** Troca feita pelo próprio usuário: grava a senha nova, limpa a flag e devolve a nova versão da sessão. */
export async function trocarSenhaObrigatoria(db: AnyDb, usuarioId: number, senha: string) {
  if (senha.length < SENHA_MINIMA) throw new Error("Senha curta demais");
  const [u] = await db
    .update(t.usuarios)
    .set({
      senhaHash: await hashSenha(senha),
      trocarSenha: false,
      sessaoVersao: sql`${t.usuarios.sessaoVersao} + 1`,
    })
    .where(eq(t.usuarios.id, usuarioId))
    .returning({ sessaoVersao: t.usuarios.sessaoVersao });
  return u.sessaoVersao;
}

// ---- leitura ----

export async function listarMinisterios(db: AnyDb, ator: Ator) {
  return db
    .select()
    .from(t.ministerios)
    .where(eq(t.ministerios.igrejaId, ator.igrejaId))
    .orderBy(asc(t.ministerios.nome));
}

export async function detalheMinisterio(db: AnyDb, ator: Ator, ministerioId: number) {
  const ministerio = await ministerioDaIgreja(db, ator.igrejaId, ministerioId);
  if (!ministerio) return null;
  const lider = await temPapel(db, ator, "lider", ministerioId);
  const funcoes = await db
    .select()
    .from(t.funcoes)
    .where(eq(t.funcoes.ministerioId, ministerioId))
    .orderBy(asc(t.funcoes.nome));
  if (!lider) return { ministerio, lider, funcoes, membros: [] };

  const linhas = await db
    .select({
      id: t.membrosMinisterio.id,
      status: t.membrosMinisterio.status,
      papel: t.membrosMinisterio.papel,
      papelGlobal: t.usuarios.papelGlobal,
      nome: t.usuarios.nome,
      email: t.usuarios.email,
      telefone: t.usuarios.telefone,
    })
    .from(t.membrosMinisterio)
    .innerJoin(t.usuarios, eq(t.usuarios.id, t.membrosMinisterio.usuarioId))
    .where(eq(t.membrosMinisterio.ministerioId, ministerioId))
    .orderBy(asc(t.usuarios.nome));
  const marcadas = await db
    .select({ membroId: t.membroFuncoes.membroId, funcaoId: t.membroFuncoes.funcaoId })
    .from(t.membroFuncoes)
    // Só as aprovadas: as `desejada` aparecem na aba Pedidos.
    .where(
      and(
        inArray(t.membroFuncoes.membroId, linhas.length ? linhas.map((l) => l.id) : [0]),
        eq(t.membroFuncoes.status, "aprovada"),
      ),
    );
  const membros = linhas.map((l) => ({
    ...l,
    funcaoIds: marcadas.filter((x) => x.membroId === l.id).map((x) => x.funcaoId),
  }));
  return { ministerio, lider, funcoes, membros };
}
