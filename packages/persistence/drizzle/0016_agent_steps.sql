CREATE TABLE "agent_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"model_seq" integer,
	"tool_call_id" text,
	"status" text NOT NULL,
	"input" jsonb NOT NULL,
	"output" jsonb,
	"versions" jsonb,
	"input_tokens" integer,
	"output_tokens" integer,
	"model_call_id" uuid,
	"elapsed_ms" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "agent_steps_kind_check" CHECK (kind = ANY (ARRAY['model'::text, 'tool'::text])),
	CONSTRAINT "agent_steps_status_check" CHECK (status = ANY (ARRAY['running'::text, 'ok'::text, 'rejected'::text, 'failed'::text, 'unknown'::text])),
	CONSTRAINT "agent_steps_tool_check" CHECK ((kind = 'tool') = (tool_call_id IS NOT NULL AND model_seq IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "agent_steps" ADD CONSTRAINT "agent_steps_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "public"."design_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_steps" ADD CONSTRAINT "agent_steps_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_steps_task_seq" ON "agent_steps" USING btree ("task_id","seq");