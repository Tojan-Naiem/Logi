import { db } from "../index.js";
import { InsertLogType, logsBatchSchema, logSchema } from "../../schemas/log.js";
import { logs } from "../../schema.js";

export async function InsertLog(logsArray:InsertLogType[]){
    await db.insert(logs).values(
    logsArray.map(log => ({
      ...log,
      timestamp: new Date(log.timestamp)
    }))
  );
}