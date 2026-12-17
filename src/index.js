import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { AmazonProvider,DemoProvider } from './provider.js';
import { buildServer } from './mcp.js';

const mode=process.env.MUSIC_MODE||'demo';
const transport=process.env.MCP_TRANSPORT||'http';
if(!['demo','amazon'].includes(mode)||!['http','stdio'].includes(transport)) throw new Error('Invalid MUSIC_MODE or MCP_TRANSPORT.');
if(mode==='amazon'&&transport!=='stdio') throw new Error('Live personal data is restricted to stdio until per-user OAuth is implemented.');
const provider=mode==='amazon'?new AmazonProvider():new DemoProvider();
if(transport==='stdio') {
  await buildServer(provider).connect(new StdioServerTransport());
} else {
  const host=process.env.HOST||'127.0.0.1';
  const port=Number(process.env.PORT||8787);
  const secret=process.env.MCP_BEARER_TOKEN;
  const loopback=['127.0.0.1','::1','localhost'].includes(host);
  if(!loopback&&(!secret||secret.length<32)) throw new Error('Non-loopback HTTP requires MCP_BEARER_TOKEN of at least 32 characters.');
  const app=express();
  app.disable('x-powered-by');
  app.use((req,res,next)=>{
    if(req.headers.origin && !['http://localhost:'+port,'http://127.0.0.1:'+port].includes(req.headers.origin)) return res.sendStatus(403);
    if(loopback&&!['localhost:'+port,'127.0.0.1:'+port,'[::1]:'+port,'localhost','127.0.0.1','[::1]'].includes(req.headers.host)) return res.sendStatus(403);
    next();
  });
  app.get('/health',(_req,res)=>res.json({ok:true,mode}));
  app.use('/mcp',(req,res,next)=>{
    if(!secret) return next();
    const a=Buffer.from(req.headers.authorization||'');
    const b=Buffer.from('Bearer '+secret);
    if(a.length!==b.length||!timingSafeEqual(a,b)) {res.set('WWW-Authenticate','Bearer');return res.sendStatus(401);}
    next();
  });
  app.post('/mcp',express.json({limit:'128kb'}),async(req,res)=>{
    const server=buildServer(provider);
    const t=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
    res.on('close',()=>{void server.close().catch(()=>{});});
    try {await server.connect(t);await t.handleRequest(req,res,req.body);}
    catch {if(!res.headersSent)res.status(500).json({jsonrpc:'2.0',error:{code:-32603,message:'Internal server error'},id:null});}
  });
  app.all('/mcp',(_req,res)=>res.status(405).set('Allow','POST').end());
  app.listen(port,host,()=>console.error('Demo MCP listening on '+host+':'+port+'/mcp'));
}
