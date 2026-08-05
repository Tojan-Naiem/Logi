export type InsertLog={
    timestamp:string,
    level:"debug"|"info"|"warn"|"error",
    service:string,
    message:string,
    attributes?:Record<string,string|number|boolean>
}