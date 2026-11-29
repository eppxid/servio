CREATE TYPE "public"."provedor_musica" AS ENUM('spotify', 'deezer', 'youtube', 'cifra');--> statement-breakpoint
CREATE TABLE "repertorio_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"igreja_id" integer NOT NULL,
	"item_id" integer NOT NULL,
	"provedor" "provedor_musica" NOT NULL,
	"url" text NOT NULL,
	"ordem" integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "repertorio_links_item_provedor" ON "repertorio_links" USING btree ("item_id","provedor");--> statement-breakpoint
ALTER TABLE "repertorio_links" ADD CONSTRAINT "repertorio_links_igreja_id_igrejas_id_fk" FOREIGN KEY ("igreja_id") REFERENCES "public"."igrejas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repertorio_links" ADD CONSTRAINT "repertorio_links_item_id_repertorio_itens_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."repertorio_itens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
INSERT INTO "repertorio_links" ("igreja_id", "item_id", "provedor", "url", "ordem")
SELECT "igreja_id", "id", 'spotify', "link_spotify", 1 FROM "repertorio_itens" WHERE "link_spotify" IS NOT NULL AND "link_spotify" <> '';--> statement-breakpoint
INSERT INTO "repertorio_links" ("igreja_id", "item_id", "provedor", "url", "ordem")
SELECT "igreja_id", "id", 'deezer', "link_deezer", 2 FROM "repertorio_itens" WHERE "link_deezer" IS NOT NULL AND "link_deezer" <> '';--> statement-breakpoint
INSERT INTO "repertorio_links" ("igreja_id", "item_id", "provedor", "url", "ordem")
SELECT "igreja_id", "id", 'cifra', "link_cifra", 3 FROM "repertorio_itens" WHERE "link_cifra" IS NOT NULL AND "link_cifra" <> '';--> statement-breakpoint
ALTER TABLE "repertorio_itens" DROP COLUMN "link_spotify";--> statement-breakpoint
ALTER TABLE "repertorio_itens" DROP COLUMN "link_deezer";--> statement-breakpoint
ALTER TABLE "repertorio_itens" DROP COLUMN "link_cifra";--> statement-breakpoint
ALTER TABLE "repertorio_itens" DROP CONSTRAINT "repertorio_itens_escala_id_escalas_id_fk";--> statement-breakpoint
ALTER TABLE "repertorio_itens" ADD CONSTRAINT "repertorio_itens_escala_id_escalas_id_fk" FOREIGN KEY ("escala_id") REFERENCES "public"."escalas"("id") ON DELETE cascade ON UPDATE no action;
