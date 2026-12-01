CREATE TABLE "folgas_semanais" (
	"id" serial PRIMARY KEY NOT NULL,
	"igreja_id" integer NOT NULL,
	"usuario_id" integer NOT NULL,
	"dia_semana" integer NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "folgas_semanais_dia_valido" CHECK ("folgas_semanais"."dia_semana" between 0 and 6)
);
--> statement-breakpoint
ALTER TABLE "folgas_semanais" ADD CONSTRAINT "folgas_semanais_igreja_id_igrejas_id_fk" FOREIGN KEY ("igreja_id") REFERENCES "public"."igrejas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "folgas_semanais" ADD CONSTRAINT "folgas_semanais_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "folgas_semanais_unica" ON "folgas_semanais" USING btree ("usuario_id","dia_semana");