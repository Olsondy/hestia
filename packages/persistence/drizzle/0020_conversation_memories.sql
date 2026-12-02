CREATE TABLE "conversation_memories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"conversation_id" uuid NOT NULL,
	"text" text NOT NULL,
	"source_turn" integer NOT NULL,
	"quote" text NOT NULL,
	"created_by_step" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"forget_reason" text,
	"forgotten_by_step" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"forgotten_at" timestamp with time zone,
	CONSTRAINT "conversation_memories_status_check" CHECK (status = ANY (ARRAY['active'::text, 'forgotten'::text])),
	CONSTRAINT "conversation_memories_forgotten_check" CHECK ((status = 'forgotten') = (forgotten_at IS NOT NULL)),
	CONSTRAINT "conversation_memories_turn_check" CHECK (source_turn > 0)
);
--> statement-breakpoint
ALTER TABLE "conversation_memories" ADD CONSTRAINT "conversation_memories_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversation_memories_active" ON "conversation_memories" USING btree ("conversation_id") WHERE status = 'active';