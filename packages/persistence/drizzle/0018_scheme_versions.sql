CREATE TABLE "scheme_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"conversation_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"base" jsonb,
	"base_revision" integer NOT NULL,
	"name" text NOT NULL,
	"summary" text NOT NULL,
	"surface_design" jsonb NOT NULL,
	"report" jsonb NOT NULL,
	"soft_style" jsonb NOT NULL,
	"soft_choices" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"diff" jsonb NOT NULL,
	"render_id" uuid,
	"adopted_scheme_id" uuid,
	"adopted_by" text,
	"adopted_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scheme_versions_conversation_n_key" UNIQUE("conversation_id","n"),
	CONSTRAINT "scheme_versions_task_key" UNIQUE("task_id"),
	CONSTRAINT "scheme_versions_n_check" CHECK (n > 0),
	CONSTRAINT "scheme_versions_adopted_check" CHECK ((adopted_scheme_id IS NULL) = (adopted_at IS NULL))
);
--> statement-breakpoint
ALTER TABLE "scheme_versions" ADD CONSTRAINT "scheme_versions_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheme_versions" ADD CONSTRAINT "scheme_versions_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "public"."finish_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheme_versions" ADD CONSTRAINT "scheme_versions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheme_versions" ADD CONSTRAINT "scheme_versions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "public"."design_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheme_versions" ADD CONSTRAINT "scheme_versions_render_id_fkey" FOREIGN KEY ("render_id") REFERENCES "public"."project_renders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheme_versions" ADD CONSTRAINT "scheme_versions_adopted_scheme_id_fkey" FOREIGN KEY ("adopted_scheme_id") REFERENCES "public"."finish_schemes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scheme_versions_request_idx" ON "scheme_versions" USING btree ("request_id");