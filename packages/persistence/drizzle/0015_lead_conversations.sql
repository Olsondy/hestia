CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"started_by" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"archived_by" text,
	CONSTRAINT "conversations_archived_check" CHECK ((archived_at IS NULL) = (archived_by IS NULL))
);
--> statement-breakpoint
ALTER TABLE "design_tasks" ADD COLUMN "conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "design_tasks" ADD COLUMN "turn" integer;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_one_open" ON "conversations" USING btree ("project_id") WHERE archived_at IS NULL;--> statement-breakpoint
CREATE INDEX "conversations_project_recent" ON "conversations" USING btree ("project_id","started_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "design_tasks" ADD CONSTRAINT "design_tasks_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_tasks" ADD CONSTRAINT "design_tasks_conversation_turn_key" UNIQUE("conversation_id","turn");--> statement-breakpoint
ALTER TABLE "design_tasks" ADD CONSTRAINT "design_tasks_turn_check" CHECK (((conversation_id IS NULL) = (turn IS NULL)) AND (turn IS NULL OR turn > 0));