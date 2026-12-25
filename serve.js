import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("./public/",import.meta.url));
const types={".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".json":"application/json",".css":"text/css",".txt":"text/plain"};
const server=http.createServer(async(req,res)=>{
  if(req.method!=="GET" && req.method!=="HEAD"){
    res.writeHead(405,{"Allow":"GET, HEAD"});
    res.end();
    return;
  }
  try{
    if(!req.url || !req.url.startsWith("/") || req.url.startsWith("//")) throw Error("Invalid path");
    const pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
    const file=path.resolve(root,"."+pathname+(pathname.endsWith("/")?"index.html":""));
    if(!file.startsWith(root)) throw Error("Invalid path");
    const content=await fs.readFile(file);
    res.writeHead(200,{"Content-Type":types[path.extname(file)]||"application/octet-stream","Access-Control-Allow-Origin":"*","X-Content-Type-Options":"nosniff","Content-Length":content.length});
    res.end(req.method==="HEAD"?undefined:content);
  }catch{res.writeHead(404);res.end(req.method==="HEAD"?undefined:"Not found");}
}).listen(Number(process.env.PORT||8787),"127.0.0.1",()=>console.log("Local site ready",server.address().port));
