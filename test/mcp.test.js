import test from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {buildServer} from '../src/mcp.js';
import {DemoProvider} from '../src/provider.js';

test('MCP discovery and demo round trip',async()=>{
  const server=buildServer(new DemoProvider());
  const client=new Client({name:'test',version:'1.0.0'});
  const [c,s]=InMemoryTransport.createLinkedPair();
  await server.connect(s);
  await client.connect(c);
  try {
    const tools=await client.listTools();
    assert.equal(tools.tools.length,9);
    assert.equal(tools.tools.find(t=>t.name==='remove_tracks').annotations.destructiveHint,true);
    const search=await client.callTool({name:'search_music',arguments:{kind:'tracks',query:'Morning'}});
    assert.equal(search.structuredContent.mode,'demo');
    const track=search.structuredContent.data.items[0];
    const denied=await client.callTool({name:'create_playlist',arguments:{title:'Test',trackIds:[track.id],confirm:false}});
    assert.equal(denied.isError,true);
    const result=await client.callTool({name:'create_playlist',arguments:{title:'Test',trackIds:[track.id],confirm:true}});
    assert.equal(result.structuredContent.data.trackCount,1);
  } finally {await client.close();await server.close();}
});
