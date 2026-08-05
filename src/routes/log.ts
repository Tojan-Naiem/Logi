import {Router} from "express"
import { InsertLogType, logsBatchSchema, logSchema } from "../schemas/log.js";
import z from "zod";
import { RejectedLog } from "../types.js";
import { InsertLog } from "../db/queries/log.js";

export const logRouter=Router();

logRouter.post("/logs",async (req,res)=>{
      const batchResult = z.object({
    logs: z.array(z.unknown())
  }).safeParse(req.body);


  if (!batchResult.success) {
    return res.status(400).json({
      error: "Invalid request structure"
    });
}
  const accepted:InsertLogType[]=[]
  const rejected:RejectedLog[]=[]
  
  batchResult.data?.logs.forEach((log,index)=>{
    const result=logSchema.safeParse(log)
    if(!result.success){
        rejected.push({
            "index":index,
            "reason":result.error.issues.map(issue => issue.message)
      .join(", ")
        })
     
    }
    else{
        accepted.push(result.data)
    }
  })
  if(accepted.length===0){
    return res.status(400).json({
        "accepted":0,
        rejected
    })
  }
   await InsertLog(accepted)
    return res.status(200).json({
    accepted: accepted.length,
    rejected
  });


})