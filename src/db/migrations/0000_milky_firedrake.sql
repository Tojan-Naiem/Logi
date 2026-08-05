CREATE TYPE "public"."level" AS ENUM('debug', 'info', 'warn', 'error');--> statement-breakpoint
CREATE TABLE "logs" (
	"id" bigserial NOT NULL,
	"timestamp" timestamp with time zone NOT NULL,
	"level" "level" NOT NULL,
	"service" text NOT NULL,
	"message" text NOT NULL,
	"attributes" jsonb,
	PRIMARY KEY("timestamp", "id")
) PARTITION BY RANGE(timestamp);
--> statement-breakpoint

CREATE TABLE logs_2026_08_04
PARTITION OF logs
FOR VALUES FROM ('2026-08-04') TO ('2026-08-05');
--> statement-breakpoint

CREATE TABLE logs_default
PARTITION OF logs DEFAULT;
--> statement-breakpoint
CREATE INDEX "logs_service_timestamp_idx" ON "logs" USING btree ("service","timestamp" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "logs_level_timestamp_idx" ON "logs" USING btree ("level","timestamp" DESC NULLS LAST);--> statement-breakpoint

CREATE INDEX "logs_timestamp_id_idx"
ON "logs" ("timestamp" DESC, "id" DESC);

CREATE INDEX "logs_attributes_gin_idx"
ON "logs"
USING gin(attributes);