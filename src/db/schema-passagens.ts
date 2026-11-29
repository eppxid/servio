import { index, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { eventos, igrejas, usuarios } from "./schema";

export const cultoPassagens = pgTable(
  "culto_passagens",
  {
    id: serial("id").primaryKey(),
    igrejaId: integer("igreja_id").notNull().references(() => igrejas.id),
    eventoId: integer("evento_id").notNull().references(() => eventos.id, { onDelete: "cascade" }),
    /** Texto livre no banco: a lista fica em `CATEGORIAS` e cresce sem migration. */
    categoria: text("categoria").notNull(),
    livro: text("livro").notNull(),
    capitulo: integer("capitulo").notNull(),
    versiculos: text("versiculos"),
    versao: text("versao"),
    observacao: text("observacao"),
    ordem: integer("ordem").notNull(),
    criadoPor: integer("criado_por").references(() => usuarios.id, { onDelete: "set null" }),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("culto_passagens_evento").on(t.eventoId, t.categoria, t.ordem)],
);
