import z from "zod";

export const logSchema = z.object({
  timestamp: z.string().refine(
    (value) => {
      const date = new Date(value);
      if (isNaN(date.getTime())) {
        return false;
      }
      const now = new Date();
      const fiveMinutesLater = new Date(now.getTime() + 5 * 60 * 1000);
      return date <= fiveMinutesLater;
    },
    {
      message:
        "Timestamp must be valid ISO 8601 and not more than 5 minutes in the future",
    },
  ),
  level: z.enum(["debug", "info", "warn", "error"]),
  service: z.string().min(1),
  message: z.string().min(1),
  attributes: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
    .optional(),
});

export const logsBatchSchema = z.object({
  logs: z.array(logSchema),
});

export const logFilterSchema = z.object({
  service: z.string().optional(),

  level: z.enum(["debug", "info", "warn", "error"]).optional(),
  q: z.string().optional(),
});

export const logsQuerySchema = logFilterSchema
  .extend({
    since: z
      .string()
      .optional()
      .refine(
        (value) => {
          if (!value) return true;

          return !isNaN(new Date(value).getTime());
        },
        {
          message: "Invalid since timestamp",
        },
      )
      .transform((value) => {
        return value ? new Date(value) : undefined;
      }),

    until: z
      .string()
      .optional()
      .refine(
        (value) => {
          if (!value) return true;

          return !isNaN(new Date(value).getTime());
        },
        {
          message: "Invalid until timestamp",
        },
      )
      .transform((value) => {
        return value ? new Date(value) : undefined;
      }),

    limit: z
      .string()
      .optional()
      .refine(
        (val) => {
          if (!val) return true;

          return !isNaN(Number(val));
        },
        {
          message: "limit must be numeric",
        },
      )
      .transform((val) => (val ? Number(val) : 100))
      .refine((val) => val >= 1 && val <= 1000, {
        message: "limit must be between 1 and 1000",
      }),

    cursor: z.string().optional(),
  })
  .refine(
    (data) => {
      if (!data.since || !data.until) return true;
      return new Date(data.until) > new Date(data.since);
    },
    {
      message: "until must be later than since",
    },
  );



export const aggregateLogsSchema =
  logFilterSchema.extend({

     since: z
      .string()
      .refine(
        (value) => {
          return !isNaN(new Date(value).getTime());
        },
        {
          message: "Invalid since timestamp",
        },
      )
      .transform((value) => new Date(value)),

    until: z
      .string()
      .refine(
        (value) => {
          return !isNaN(new Date(value).getTime());
        },
        {
          message: "Invalid until timestamp",
        },
      )
      .transform((value) => new Date(value)),


    bucket: z.enum([
      "1m",
      "5m",
      "1h",
      "1d",
    ]),


    group_by: z
      .enum([
        "service",
        "level",
      ])
      .optional(),

  })
  .refine((data) => data.until > data.since, {
  message: "until must be later than since",
});



export type InsertLogType = z.infer<typeof logSchema>;
