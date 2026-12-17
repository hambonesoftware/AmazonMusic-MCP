import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MusicError,tasteProfile } from './provider.js';
const id=z.string().min(1).max(200).regex(/^[A-Za-z0-9_:-]+$/);
const ids=z.array(id).min(1).max(100);
const page={limit:z.number().int().min(1).max(100).default(20),cursor:z.string().min(1).max(2048).optional()};
const confirm=z.literal(true).describe('True only after the user explicitly authorizes the exact playlist change.');
export function buildServer(provider) {
  const server=new McpServer({name:'amazon-music-mcp',version:'0.1.0'});
  function tool(name,description,inputSchema,handler,write=false,destructive=false,idempotent=false) {
    server.registerTool(name,{description,inputSchema,annotations:{readOnlyHint:!write,destructiveHint:destructive,openWorldHint:provider.mode==='amazon',idempotentHint:!write||idempotent}},async args=>{
      try {
        const data={mode:provider.mode, ...(provider.mode==='demo'?{notice:'Fictional demo data; no Amazon account is connected.'}:{}), data:await handler(args)};
        return {content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data};
      } catch(err) {
        const message=err instanceof MusicError?err.message:'Music operation failed. Check network and server configuration.';
        return {isError:true,content:[{type:'text',text:message}]};
      }
    });
  }
  tool('music_status','Check whether this connector is in fictional demo mode or configured Amazon mode. Does not verify live credentials.',{},()=>({writesEnabled:provider.writes,liveVerified:false}));
  tool('search_music','Search for tracks, albums, artists or playlists. Use returned IDs; never invent track IDs.',{kind:z.enum(['tracks','albums','artists','playlists']),query:z.string().trim().min(1).max(300),artist:z.string().trim().min(1).max(300).optional().describe('Optional artist filter for track searches only.'),...page},args=>provider.search(args));
  tool('get_library','Read saved tracks, liked songs, recent listening, owned/followed playlists, saved albums or followed artists. Paginate using nextToken.',{kind:z.enum(['tracks','liked','history','owned','followed','albums','artists']),...page},args=>provider.library(args));
  tool('get_playlist_tracks','Read a playlist and its entry IDs, needed for removal.',{playlistId:id,...page},args=>provider.playlistTracks(args));
  tool('analyze_music_taste','Count artists from one page of recently played tracks. This is a sample, not lifetime history.',{...page},async args=>{
    const result=await provider.library({kind:'history',...args});
    return {...tasteProfile(result.items||[]),nextToken:result.nextToken};
  });
  tool('recommend_music','Search the catalog for music matching a requested artist or style. Recommendations are catalog matches, not an Amazon personalization algorithm.',{query:z.string().trim().min(1).max(300),...page},args=>provider.search({kind:'tracks',...args}));
  if(provider.writes) {
    tool('create_playlist','Create a PRIVATE playlist only after user approval of title and track IDs.',{title:z.string().trim().min(1).max(150),description:z.string().max(500).optional(),trackIds:z.array(id).max(100).default([]),confirm},args=>provider.createPlaylist(args),true,false,false);
    tool('add_tracks','Append tracks by catalog ID; skips duplicates. Ask for user approval first.',{playlistId:id,trackIds:ids,confirm},args=>provider.addTracks(args),true,false,true);
    tool('remove_tracks','Remove specific playlist entries (not catalog IDs). Ask for user approval first.',{playlistId:id,entryIds:ids,confirm},args=>provider.removeTracks(args),true,true,false);
  }
  return server;
}
