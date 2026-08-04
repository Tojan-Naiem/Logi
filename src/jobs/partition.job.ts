import { sql } from "drizzle-orm";
import { db } from "../db/index.js";
function formatDate(date: Date) {
  return date.toISOString().split("T")[0];
}
function addDate(date:Date,day:number){
    const res=new Date(date)
    res.setUTCDate(date.getUTCDate() + day);
    return res;
}
export async function createNextPartition(date:Date) {
  const start = formatDate(date);
  const end =formatDate(addDate(date,1));
  const partitionName = `logs_${start.replaceAll("-", "_")}`;

  await db.execute(
    sql.raw(
      `
        CREATE TABLE IF NOT EXISTS ${partitionName}
        PARTITION OF logs
        FOR VALUES FROM ('${start}')
        TO ('${end}');
        `,
    ),
  );

}
export async function ensurePartition(daysAhead:number){
    const today=new Date()
    for(let i=0;i<=daysAhead;i++){
        const date=addDate(today,i);
        try{
        await createNextPartition(date)
        }catch(err){
              console.error(
        `Failed creating partition for ${formatDate(date)}`,
        err
    );i
        }
    }
}