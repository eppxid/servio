import { sql } from "drizzle-orm";
import { index, integer, pgEnum, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { escalas, igrejas, ministerios, usuarios } from "./schema";

export const repertorioItens = pgTable(
  "repertorio_itens",
  {
    id: serial("id").primaryKey(),
    igrejaId: integer("igreja_id").notNull().references(() => igrejas.id),
    escalaId: integer("escala_id").notNull().references(() => escalas.id, { onDelete: "cascade" }),
    ordem: integer("ordem").notNull(),
    titulo: text("titulo").notNull(),
    artista: text("artista"),
    tom: text("tom"),
    observacao: text("observacao"),
    /** Música da biblioteca de onde o item foi copiado; o item é uma cópia e não muda com ela. */
    musicaId: integer("musica_id").references(() => musicas.id, { onDelete: "set null" }),
    criadoPor: integer("criado_por").references(() => usuarios.id),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("repertorio_escala").on(t.escalaId, t.ordem), index("repertorio_itens_musica").on(t.musicaId)],
);

export const provedorMusica = pgEnum("provedor_musica", ["spotify", "deezer", "youtube", "cifra"]);

/** Links de uma música. O índice único (item, provedor) é o que limita a um link por provedor; relaxar = trocar o índice. */
export const repertorioLinks = pgTable(
  "repertorio_links",
  {
    id: serial("id").primaryKey(),
    igrejaId: integer("igreja_id").notNull().references(() => igrejas.id),
    itemId: integer("item_id").notNull().references(() => repertorioItens.id, { onDelete: "cascade" }),
    provedor: provedorMusica("provedor").notNull(),
    url: text("url").notNull(),
    ordem: integer("ordem").notNull(),
  },
  (t) => [uniqueIndex("repertorio_links_item_provedor").on(t.itemId, t.provedor)],
);

/** Biblioteca de músicas do ministério. Título e artista não se repetem no ministério (sem distinção de caixa). */
export const musicas = pgTable(
  "musicas",
  {
    id: serial("id").primaryKey(),
    igrejaId: integer("igreja_id").notNull().references(() => igrejas.id),
    ministerioId: integer("ministerio_id").notNull().references(() => ministerios.id),
    titulo: text("titulo").notNull(),
    artista: text("artista"),
    tom: text("tom"),
    bpm: integer("bpm"),
    observacao: text("observacao"),
    criadoPor: integer("criado_por").references(() => usuarios.id),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("musicas_ministerio_titulo_artista").on(
      t.ministerioId,
      sql`lower(${t.titulo})`,
      sql`lower(coalesce(${t.artista}, ''))`,
    ),
    index("musicas_igreja_ministerio").on(t.igrejaId, t.ministerioId),
  ],
);

export const musicasLinks = pgTable(
  "musicas_links",
  {
    id: serial("id").primaryKey(),
    igrejaId: integer("igreja_id").notNull().references(() => igrejas.id),
    musicaId: integer("musica_id").notNull().references(() => musicas.id, { onDelete: "cascade" }),
    provedor: provedorMusica("provedor").notNull(),
    url: text("url").notNull(),
    ordem: integer("ordem").notNull(),
  },
  (t) => [uniqueIndex("musicas_links_musica_provedor").on(t.musicaId, t.provedor)],
);
