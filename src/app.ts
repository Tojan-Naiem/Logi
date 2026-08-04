import express from "express";

export const app=express()
const PORT=8080
app.use(express.json())