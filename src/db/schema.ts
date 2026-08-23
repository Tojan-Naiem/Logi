import {
  bigint,
  bigserial,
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
    primaryKey({
      name: "logs_pkey",
      columns: [table.timestamp, table.id],
    }),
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
export const apiKeys = pgTable("api_keys", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  name: text("name").notNull().unique(),
  keyHash: text("key_hash").notNull().unique(),
  scopes: text("scopes").array().notNull(),
  createdAt: timestamp("created_at", {
    withTimezone: true,
  })
    .defaultNow()
    .notNull(),
});

export type NewLog = typeof logs.$inferInsert;
