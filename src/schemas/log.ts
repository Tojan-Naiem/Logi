import z from "zod";

export const logSchema=z.object({
    timestamp:z.string().refine((value)=>{
        const date=new Date(value);
        return !isNaN(date.getTime())
    },{
        message:"Invalid ISO timestamp"
    }),
    level:z.enum([
         "debug",
    "info",
    "warn",
    "error",  
    ]),
    service:z.string().min(1),
    message:z.string().min(1),
    attributes:z.record(
        z.string(),
        z.union([
            z.string(),
        z.number(),
        z.boolean()
        ])
    ).optional()

})

export const logsBatchSchema=z.object({
    logs:z.array(logSchema)
})

export type InsertLogType = z.infer<typeof logSchema>;