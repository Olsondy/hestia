CREATE TABLE "workspace_support_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" text,
	"actor" text NOT NULL,
	"session_id" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"pages" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspace_support_visits" ADD CONSTRAINT "workspace_support_visits_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_support_visits" ADD CONSTRAINT "workspace_support_visits_user_id_hestia_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."hestia_auth_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_support_visits_session" ON "workspace_support_visits" USING btree ("workspace_id","session_id");--> statement-breakpoint
CREATE INDEX "workspace_support_visits_recent" ON "workspace_support_visits" USING btree ("workspace_id","started_at" DESC NULLS LAST);