CREATE TABLE "musicas" (
	"id" serial PRIMARY KEY NOT NULL,
	"igreja_id" integer NOT NULL,
	"ministerio_id" integer NOT NULL,
	"titulo" text NOT NULL,
	"artista" text,
	"tom" text,
	"bpm" integer,
	"observacao" text,
	"criado_por" integer,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "musicas_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"igreja_id" integer NOT NULL,
	"musica_id" integer NOT NULL,
	"provedor" "provedor_musica" NOT NULL,
	"url" text NOT NULL,
	"ordem" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "repertorio_itens" ADD COLUMN "musica_id" integer;--> statement-breakpoint
ALTER TABLE "musicas" ADD CONSTRAINT "musicas_igreja_id_igrejas_id_fk" FOREIGN KEY ("igreja_id") REFERENCES "public"."igrejas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "musicas" ADD CONSTRAINT "musicas_ministerio_id_ministerios_id_fk" FOREIGN KEY ("ministerio_id") REFERENCES "public"."ministerios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "musicas" ADD CONSTRAINT "musicas_criado_por_usuarios_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "musicas_links" ADD CONSTRAINT "musicas_links_igreja_id_igrejas_id_fk" FOREIGN KEY ("igreja_id") REFERENCES "public"."igrejas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "musicas_links" ADD CONSTRAINT "musicas_links_musica_id_musicas_id_fk" FOREIGN KEY ("musica_id") REFERENCES "public"."musicas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "musicas_ministerio_titulo_artista" ON "musicas" USING btree ("ministerio_id",lower("titulo"),lower(coalesce("artista", '')));--> statement-breakpoint
CREATE INDEX "musicas_igreja_ministerio" ON "musicas" USING btree ("igreja_id","ministerio_id");--> statement-breakpoint
CREATE UNIQUE INDEX "musicas_links_musica_provedor" ON "musicas_links" USING btree ("musica_id","provedor");--> statement-breakpoint
ALTER TABLE "repertorio_itens" ADD CONSTRAINT "repertorio_itens_musica_id_musicas_id_fk" FOREIGN KEY ("musica_id") REFERENCES "public"."musicas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "repertorio_itens_musica" ON "repertorio_itens" USING btree ("musica_id");--> statement-breakpoint
INSERT INTO "musicas" ("igreja_id", "ministerio_id", "titulo", "artista", "tom", "observacao", "criado_por")
SELECT DISTINCT ON (e."ministerio_id", lower(btrim(i."titulo")), lower(btrim(coalesce(i."artista", ''))))
  i."igreja_id", e."ministerio_id", btrim(i."titulo"), nullif(btrim(i."artista"), ''), i."tom", i."observacao", i."criado_por"
FROM "repertorio_itens" i JOIN "escalas" e ON e."id" = i."escala_id"
ORDER BY e."ministerio_id", lower(btrim(i."titulo")), lower(btrim(coalesce(i."artista", ''))), i."criado_em" DESC, i."id" DESC;--> statement-breakpoint
UPDATE "repertorio_itens" AS i SET "musica_id" = m."id"
FROM "escalas" e, "musicas" m
WHERE e."id" = i."escala_id" AND m."ministerio_id" = e."ministerio_id"
  AND lower(m."titulo") = lower(btrim(i."titulo"))
  AND lower(coalesce(m."artista", '')) = lower(btrim(coalesce(i."artista", '')))
  AND i."musica_id" IS NULL;--> statement-breakpoint
INSERT INTO "musicas_links" ("igreja_id", "musica_id", "provedor", "url", "ordem")
SELECT l."igreja_id", fonte."musica_id", l."provedor", l."url", l."ordem"
FROM (
  SELECT DISTINCT ON (i."musica_id") i."musica_id", i."id" AS "item_id"
  FROM "repertorio_itens" i
  WHERE i."musica_id" IS NOT NULL AND EXISTS (SELECT 1 FROM "repertorio_links" x WHERE x."item_id" = i."id")
  ORDER BY i."musica_id", i."criado_em" DESC, i."id" DESC
) fonte JOIN "repertorio_links" l ON l."item_id" = fonte."item_id";
