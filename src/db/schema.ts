import {
  bigint,
  bigserial,
  index,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const levelEnum = pgEnum("level", ["debug", "info", "warn", "error"]);

export const logs = pgTable(
  "logs",
  {
    id: bigserial("id", { mode: "number" }).notNull(),
    timestamp: timestamp("timestamp", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    level: levelEnum().notNull(),
    service: text("service").notNull(),
    message: text("message").notNull(),
    attributes: jsonb("attributes"),
  },
  (table) => [
    index("logs_service_timestamp_idx").on(
      table.service,
      table.timestamp.desc(),
    ),
    index("logs_level_timestamp_idx").on(table.level, table.timestamp.desc()),
  ],
);

export const logsMinutely = pgTable(
  "logs_minutely",
  {
    bucketStart: timestamp("bucket_start", {
      withTimezone: true,
    }).notNull(),

    service: text("service").notNull(),

    level: levelEnum("level").notNull(),

    count: bigint("count", {
      mode: "number",
    })
      .notNull()
      .default(0),
  },
  (table) => [
    primaryKey({
      columns: [table.bucketStart, table.service, table.level],
    }),
  ],
);

export type NewLog = typeof logs.$inferInsert;
