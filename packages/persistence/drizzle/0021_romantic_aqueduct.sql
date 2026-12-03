ALTER TABLE "project_renders" ADD COLUMN "output" jsonb;--> statement-breakpoint
ALTER TABLE "project_renders" ADD COLUMN "preview_resource_id" uuid;--> statement-breakpoint
ALTER TABLE "finish_scheme_revisions" ADD COLUMN "floor_renders" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "finish_schemes" ADD COLUMN "floor_renders" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "scheme_versions" ADD COLUMN "floor_renders" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "project_renders" ADD CONSTRAINT "project_renders_preview_resource_id_fkey" FOREIGN KEY ("preview_resource_id") REFERENCES "public"."resources"("id") ON DELETE no action ON UPDATE no action;