import { findLogs } from "../db/queries/log.js";
import { InsertLog, LogQueryParams, LogsQuery } from "../types.js";
import { decodeCursor } from "../utils/cursor.js";

export async function getLogs(query:LogsQuery){
     const params:LogQueryParams = {
    ...query,
    limit: query.limit ?? 100,

    cursor: query.cursor
      ? decodeCursor(query.cursor)
      : undefined,
 
  };

    const rows=await findLogs(params);


}