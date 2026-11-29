CREATE TABLE "culto_passagens" (
	"id" serial PRIMARY KEY NOT NULL,
	"igreja_id" integer NOT NULL,
	"evento_id" integer NOT NULL,
	"categoria" text NOT NULL,
	"livro" text NOT NULL,
	"capitulo" integer NOT NULL,
	"versiculos" text,
	"versao" text,
	"observacao" text,
	"ordem" integer NOT NULL,
	"criado_por" integer,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "culto_passagens" ADD CONSTRAINT "culto_passagens_igreja_id_igrejas_id_fk" FOREIGN KEY ("igreja_id") REFERENCES "public"."igrejas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "culto_passagens" ADD CONSTRAINT "culto_passagens_evento_id_eventos_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "culto_passagens" ADD CONSTRAINT "culto_passagens_criado_por_usuarios_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "culto_passagens_evento" ON "culto_passagens" USING btree ("evento_id","categoria","ordem");