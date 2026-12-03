ALTER TABLE "finish_schemes" ADD COLUMN "cover_shot" jsonb;--> statement-breakpoint
ALTER TABLE "finish_schemes" ADD COLUMN "next_render_id" uuid;--> statement-breakpoint
ALTER TABLE "scheme_versions" ADD COLUMN "cover_shot" jsonb;--> statement-breakpoint
ALTER TABLE "scheme_versions" ADD COLUMN "next_render_id" uuid;--> statement-breakpoint
ALTER TABLE "finish_schemes" ADD CONSTRAINT "finish_schemes_next_render_id_fkey" FOREIGN KEY ("next_render_id") REFERENCES "public"."project_renders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheme_versions" ADD CONSTRAINT "scheme_versions_next_render_id_fkey" FOREIGN KEY ("next_render_id") REFERENCES "public"."project_renders"("id") ON DELETE set null ON UPDATE no action;