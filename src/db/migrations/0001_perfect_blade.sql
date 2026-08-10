CREATE TABLE "logs_minutely" (
	"bucket_start" timestamp with time zone NOT NULL,
	"service" text NOT NULL,
	"level" "level" NOT NULL,
	"count" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "logs_minutely_bucket_start_service_level_pk" PRIMARY KEY("bucket_start","service","level")
);
--> statement-breakpoint
DROP INDEX IF EXISTS "logs_timestamp_idx";