import {Router} from "express"

const logRouter=Router();

logRouter.post("/logs",(req,res)=>{
    const logs=req.body;
    if(!Array.isArray(logs)){
        return res.status(400).json({
            error:"logs must be an array"
        })
    }

})