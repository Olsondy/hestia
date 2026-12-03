ALTER TABLE "finish_scheme_revisions" ADD COLUMN "room_renders" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "finish_schemes" ADD COLUMN "room_renders" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "scheme_versions" ADD COLUMN "room_renders" jsonb DEFAULT '[]'::jsonb NOT NULL;