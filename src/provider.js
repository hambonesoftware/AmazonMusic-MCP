import { randomUUID } from 'node:crypto';

export class MusicError extends Error {}
const clone = value => structuredClone(value);
const segment = value => encodeURIComponent(value);
const pageParams = ({ limit = 20, cursor } = {}) => ({ first: limit, after: cursor });

export class AmazonProvider {
  mode = 'amazon';
  constructor(env = process.env, fetcher = fetch) {
    this.env = env;
    this.fetcher = fetcher;
    this.writes = env.AMAZON_ENABLE_WRITES === 'true';
    this.refreshable = !!(env.AMAZON_CLIENT_ID && env.AMAZON_CLIENT_SECRET && env.AMAZON_REFRESH_TOKEN);
    if (!env.AMAZON_DEVICE_ID || (!env.AMAZON_ACCESS_TOKEN && !this.refreshable)) {
      throw new MusicError('Amazon mode requires a device ID and approved LWA access or refresh credentials.');
    }
  }
  async token() {
    if (!this.refreshable) return this.env.AMAZON_ACCESS_TOKEN;
    if (this.cachedToken && Date.now() < this.expiresAt) return this.cachedToken;
    if (!this.pendingToken) {
      this.pendingToken = (async () => {
        const r = await this.fetcher('https://api.amazon.com/auth/o2/token', {
          method: 'POST', redirect: 'error',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: this.env.AMAZON_REFRESH_TOKEN,
            client_id: this.env.AMAZON_CLIENT_ID, client_secret: this.env.AMAZON_CLIENT_SECRET }),
          signal: AbortSignal.timeout(15000)
        });
        if (!r.ok) throw new MusicError('Login with Amazon token refresh failed (HTTP ' + r.status + '). Check approval and credentials.');
        const data = await r.json();
        if (typeof data.access_token !== 'string' || !data.access_token) throw new MusicError('Login with Amazon returned no access token.');
        this.cachedToken = data.access_token;
        this.expiresAt = Date.now() + Math.max(0, Number(data.expires_in || 0) - 60) * 1000;
        return this.cachedToken;
      })().finally(() => { this.pendingToken = null; });
    }
    return this.pendingToken;
  }
  async request(path, { method = 'GET', params = {}, body } = {}) {
    const url = new URL('https://api.music.amazon.com/v2' + path);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const token = await this.token();
    const r = await this.fetcher(url, {
      method, redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, 'X-Amzn-Device-Id': this.env.AMAZON_DEVICE_ID,
        Accept: 'application/json', ...(body ? {'Content-Type':'application/json'} : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15000)
    });
    if (!r.ok) {
      let hint = '';
      if (r.status === 401 || r.status === 403) hint = ' Check Amazon developer approval, token and OAuth scopes.';
      if (r.status === 429) hint = ' Rate limited; retry later.';
      throw new MusicError('Amazon Music request failed (HTTP ' + r.status + ').' + hint);
    }
    return r.status === 204 ? {} : await r.json();
  }
  search({ kind, query, artist, ...page }) {
    const searchFilters = [{query}];
    if (artist && kind === 'tracks') searchFilters.push({field:'artistName',query:artist});
    return this.request('/search/' + kind, {method:'POST',params:pageParams(page),body:{searchFilters}});
  }
  library({kind, ...page}) {
    const paths = { tracks:'/me/tracks', liked:'/me/tracks/liked', history:'/me/player/recently-played',
      owned:'/me/playlists/owned', followed:'/me/playlists/followed', albums:'/me/albums', artists:'/me/artists/followed' };
    return this.request(paths[kind], {params:pageParams(page)});
  }
  playlistTracks({playlistId, ...page}) {
    return this.request('/playlists/' + segment(playlistId) + '/tracks', {params:pageParams(page)});
  }
  requireWrites() {
    if (!this.writes) throw new MusicError('Live writes are disabled. Set AMAZON_ENABLE_WRITES=true locally after reviewing permissions.');
  }
  createPlaylist({title, description, trackIds=[]}) {
    this.requireWrites();
    return this.request('/playlists',{method:'POST',body:{title,description,visibility:'PRIVATE', ...(trackIds.length ? {trackAsins:trackIds} : {})}});
  }
  addTracks({playlistId,trackIds}) {
    this.requireWrites();
    return this.request('/playlists/' + segment(playlistId) + '/tracks',{method:'POST',body:{trackIds,addDuplicateTracks:false}});
  }
  removeTracks({playlistId,entryIds}) {
    this.requireWrites();
    return this.request('/playlists/' + segment(playlistId) + '/tracks/delete',{method:'POST',body:{entryIds}});
  }
}

const artists = [{id:'demo-artist-1',name:'Juniper Radio'},{id:'demo-artist-2',name:'Copper Satellites'},{id:'demo-artist-3',name:'Moonlit Circuit'}];
const titles = ['Morning Signals','Mile Marker','Quiet Harbor','Velvet Engine','Paper Skies','Last Lantern'];
const catalog = titles.map((title,i)=>({id:'demo-track-'+(i+1),title,artists:[artists[i%3]],duration:180+i*15,album:{id:'demo-album-'+(i%3+1),title:['Open Roads','After Midnight','Soft Horizons'][i%3]}}));
function paginate(items,{limit=20,cursor}={}) {
  if (cursor !== undefined && !/^\d+$/.test(cursor)) throw new MusicError('Invalid demo cursor.');
  const start = Number(cursor || 0);
  return {items:clone(items.slice(start,start+limit)),...(start+limit<items.length?{nextToken:String(start+limit)}:{})};
}
export class DemoProvider {
  mode='demo';
  writes=true;
  constructor() {
    this.playlists=new Map();
    this.createPlaylist({title:'Demo favorites',trackIds:catalog.slice(0,3).map(t=>t.id)});
  }
  summary(p) {
    const {entries,...rest}=p;
    return {...rest,trackCount:entries.length};
  }
  search({kind,query,artist,...page}) {
    const items=kind==='tracks'?catalog:kind==='artists'?artists:kind==='albums'?[...new Map(catalog.map(t=>[t.album.id,t.album])).values()]:[...this.playlists.values()].map(p=>this.summary(p));
    const q=query.toLowerCase();
    return paginate(items.filter(item=>JSON.stringify(item).toLowerCase().includes(q)&&(!artist||kind!=='tracks'||item.artists.some(a=>a.name.toLowerCase().includes(artist.toLowerCase())))),page);
  }
  library({kind,...page}) {
    const items={tracks:catalog,liked:catalog.slice(0,3),history:[catalog[2],catalog[0],catalog[2],catalog[1]],owned:[...this.playlists.values()].map(p=>this.summary(p)),followed:[],albums:[...new Map(catalog.map(t=>[t.album.id,t.album])).values()],artists};
    return paginate(items[kind],page);
  }
  lookup(id) {
    const p=this.playlists.get(id);
    if(!p) throw new MusicError('Demo playlist not found.');
    return p;
  }
  validateTracks(ids) {
    if(ids.some(id=>!catalog.some(t=>t.id===id))) throw new MusicError('Unknown demo track ID; search the demo catalog first.');
  }
  playlistTracks({playlistId,...page}) {
    return paginate(this.lookup(playlistId).entries.map(e=>({...catalog.find(t=>t.id===e.trackId),entryId:e.entryId})),page);
  }
  createPlaylist({title,description='',trackIds=[]}) {
    this.validateTracks(trackIds);
    const p={id:'demo-playlist-'+randomUUID(),title,description,visibility:'PRIVATE',entries:[]};
    this.playlists.set(p.id,p);
    this.addTracks({playlistId:p.id,trackIds});
    return this.summary(p);
  }
  addTracks({playlistId,trackIds}) {
    this.validateTracks(trackIds);
    const p=this.lookup(playlistId);
    for(const trackId of trackIds) if(!p.entries.some(e=>e.trackId===trackId)) p.entries.push({trackId,entryId:randomUUID()});
    return this.summary(p);
  }
  removeTracks({playlistId,entryIds}) {
    const p=this.lookup(playlistId);
    if(entryIds.some(id=>!p.entries.some(e=>e.entryId===id))) throw new MusicError('Unknown playlist entry ID.');
    p.entries=p.entries.filter(e=>!entryIds.includes(e.entryId));
    return this.summary(p);
  }
}

export function tasteProfile(tracks) {
  const counts=new Map();
  for(const track of tracks) for(const artist of track.artists || []) {
    if(typeof artist.name==='string') counts.set(artist.name,(counts.get(artist.name)||0)+1);
  }
  return {sampleSize:tracks.length,topArtists:[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,20).map(([artist,count])=>({artist,count})),
    note:'Counts describe only this page of recent tracks, not lifetime listening or genre preferences.'};
}
