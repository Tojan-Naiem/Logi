import {
  bigserial,
  index,
  jsonb,
  pgEnum,
  pgTable,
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

export type NewLog = typeof logs.$inferInsert;
