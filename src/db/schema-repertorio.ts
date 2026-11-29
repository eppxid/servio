import { index, integer, pgEnum, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { escalas, igrejas, usuarios } from "./schema";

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
    criadoPor: integer("criado_por").references(() => usuarios.id),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("repertorio_escala").on(t.escalaId, t.ordem)],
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
