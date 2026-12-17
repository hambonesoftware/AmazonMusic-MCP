import test from 'node:test';
import assert from 'node:assert/strict';
import {DemoProvider,AmazonProvider,tasteProfile} from '../src/provider.js';

test('demo search, cursor pagination, create, deduplicate and remove entry',()=>{
  const p=new DemoProvider();
  const first=p.library({kind:'tracks',limit:2});
  assert.equal(first.items.length,2);
  assert.equal(first.nextToken,'2');
  assert.notEqual(p.library({kind:'tracks',cursor:first.nextToken,limit:2}).items[0].id,first.items[0].id);
  const track=p.search({kind:'tracks',query:'Morning'}).items[0];
  const playlist=p.createPlaylist({title:'Test',trackIds:[track.id]});
  assert.equal(playlist.visibility,'PRIVATE');
  assert.equal(p.addTracks({playlistId:playlist.id,trackIds:[track.id]}).trackCount,1);
  const entry=p.playlistTracks({playlistId:playlist.id}).items[0];
  assert.equal(p.removeTracks({playlistId:playlist.id,entryIds:[entry.entryId]}).trackCount,0);
  assert.throws(()=>p.addTracks({playlistId:playlist.id,trackIds:['invalid']}),/Unknown/);
});
test('taste sample is ranked',()=>{
  const p=new DemoProvider();
  const r=tasteProfile(p.library({kind:'history'}).items);
  assert.equal(r.sampleSize,4);
  assert.equal(r.topArtists[0].count,2);
});
test('live adapter uses official endpoint, headers and payloads',async()=>{
  const calls=[];
  const f=async(url,options)=>{calls.push({url:String(url),options});return new Response(JSON.stringify({items:[]}),{status:200});};
  const p=new AmazonProvider({AMAZON_DEVICE_ID:'dev',AMAZON_ACCESS_TOKEN:'test',AMAZON_ENABLE_WRITES:'true'},f);
  await p.search({kind:'tracks',query:'rock',limit:4,cursor:'next'});
  assert.equal(calls[0].url,'https://api.music.amazon.com/v2/search/tracks?first=4&after=next');
  assert.equal(calls[0].options.headers['X-Amzn-Device-Id'],'dev');
  assert.deepEqual(JSON.parse(calls[0].options.body),{searchFilters:[{query:'rock'}]});
  await p.library({kind:'history'});
  assert.match(calls[1].url,/me\/player\/recently-played/);
  await p.createPlaylist({title:'Road',trackIds:['B123']});
  assert.deepEqual(JSON.parse(calls[2].options.body),{title:'Road',visibility:'PRIVATE',trackAsins:['B123']});
  await p.addTracks({playlistId:'p',trackIds:['B123']});
  assert.deepEqual(JSON.parse(calls[3].options.body),{trackIds:['B123'],addDuplicateTracks:false});
  await p.removeTracks({playlistId:'p',entryIds:['entry']});
  assert.match(calls[4].url,/playlists\/p\/tracks\/delete$/);
  assert.deepEqual(JSON.parse(calls[4].options.body),{entryIds:['entry']});
});
test('live writes default off and upstream errors omit secrets',async()=>{
  const p=new AmazonProvider({AMAZON_DEVICE_ID:'dev',AMAZON_ACCESS_TOKEN:'secret'},async()=>new Response('secret',{status:403}));
  assert.throws(()=>p.createPlaylist({title:'No'}),/disabled/);
  await assert.rejects(p.library({kind:'liked'}),e=>e.message.includes('403')&&!e.message.includes('secret'));
});
test('refresh token is cached',async()=>{
  let calls=0;
  const p=new AmazonProvider({AMAZON_DEVICE_ID:'dev',AMAZON_CLIENT_ID:'client',AMAZON_CLIENT_SECRET:'secret',AMAZON_REFRESH_TOKEN:'refresh'},async(url,options)=>{
    if(String(url).includes('/auth/o2/token')) {calls++;assert.equal(options.body.get('grant_type'),'refresh_token');return Response.json({access_token:'test',expires_in:3600});}
    assert.equal(options.headers.Authorization,'Bearer test');
    return Response.json({items:[]});
  });
  await Promise.all([p.library({kind:'liked'}),p.library({kind:'tracks'})]);
  assert.equal(calls,1);
});
