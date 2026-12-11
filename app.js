/* Rebobina — juego musical de líneas de tiempo
   Un equipo (celular, computador o TV) crea la sala (anfitrión): lleva la partida y hace sonar la música.
   Los demás se conectan directo a él por WebRTC (PeerJS). Con ?bc=1 se usa BroadcastChannel (pruebas). */
'use strict';
const VERSION = '1.2.2';

/* ====================== utilidades ====================== */
const $ = s => document.querySelector(s);
const LS = {
  get(k, d){ try{ const v = localStorage.getItem('rb_'+k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem('rb_'+k, JSON.stringify(v)); }catch(e){} },
  del(k){ try{ localStorage.removeItem('rb_'+k); }catch(e){} }
};
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
const shuffle = a => { a = a.slice(); for(let i=a.length-1;i>0;i--){ const j=Math.random()*(i+1)|0; [a[i],a[j]]=[a[j],a[i]]; } return a; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const hash = s => { let h = 5381; for(const c of s) h = (h*33 ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const stripTitle = t => String(t||'').replace(/\s*[\(\[][^\)\]]*(remaster|version|versión|live|en vivo|mono|stereo|edit|mix|feat|ft\.|with|from|bonus|deluxe|single)[^\)\]]*[\)\]]/ig,'').replace(/\s+-\s+.*(remaster|version|versión|live|en vivo|mono|stereo|edit|mix|from|single).*$/i,'').trim();
const firstArtist = a => String(a||'').split(/\s*(?:&|,| feat\.? | ft\.? | y | x | with )\s*/i)[0].trim();
let toastT;
function toast(m, ms){ const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(()=>t.classList.remove('on'), ms||2600); }
const IC = {
  back:'<path d="M15 5l-7 7 7 7"/>', close:'<path d="M6 6l12 12M18 6L6 18"/>', plus:'<path d="M12 5v14M5 12h14"/>',
  play:'<path d="M8 5.5v13l11-6.5z"/>', pause:'<path d="M8 5v14M16 5v14"/>', redo:'<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/>',
  skip:'<path d="M6 5.5v13l9-6.5z"/><path d="M18 5v14"/>', next:'<path d="M5 12h13M13 6l6 6-6 6"/>', check:'<path d="M5 12.5l4.5 4.5L19 7"/>',
  join:'<path d="M14 4h5v16h-5"/><path d="M4 12h11M11 8l4 4-4 4"/>', decks:'<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M7 4h10"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6M12 17h.01"/>',
  share:'<path d="M12 4v11M8 8l4-4 4 4"/><path d="M5 13v6h14v-6"/>', music:'<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  here:'<path d="M12 5v14M7 14l5 5 5-5"/>', speaker:'<rect x="6" y="3" width="12" height="18" rx="2"/><circle cx="12" cy="14" r="3.2"/><path d="M12 7h.01"/>',
  trash:'<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>', swords:'<path d="M5 5l9 9M19 5l-9 9M4 16l4 4M20 16l-4 4"/>'
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${IC[n]||''}</svg>`;
const decCol = y => `var(--d${y<1960?50:y<1970?60:y<1980?70:y<1990?80:y<2000?90:y<2010?'00':y<2020?10:20})`;
function show(id){ document.querySelectorAll('.screen').forEach(s=>s.classList.toggle('on', s.id==='s-'+id)); $('#app').classList.toggle('wide', id==='landing'); window.scrollTo(0,0); if(id==='home') dealHome(); }
const AVC = ['var(--sun)','var(--pink)','var(--mint)','var(--sky)','var(--orange)','var(--lilac)','#a6e34a','#ff9ecb'];
const avHTML = (name, i) => `<span class="av" style="--avc:${AVC[i % AVC.length]}">${esc((name||'?').trim().charAt(0).toUpperCase())}</span>`;
const IS_STANDALONE = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

/* ====================== sonidos ====================== */
const SFX = {
  ctx:null,
  init(){ try{ if(!this.ctx) this.ctx = new (window.AudioContext||window.webkitAudioContext)(); if(this.ctx.state==='suspended') this.ctx.resume(); }catch(e){} },
  tone(f, d, type, v, when){ if(!this.ctx) return; const c=this.ctx, o=c.createOscillator(), g=c.createGain(), t=c.currentTime+(when||0);
    o.type=type||'sine'; o.frequency.value=f; g.gain.setValueAtTime(v||.18,t); g.gain.exponentialRampToValueAtTime(.001,t+d); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t+d); },
  ok(){ this.tone(660,.14,'triangle',.2); this.tone(990,.22,'triangle',.2,.1); },
  bad(){ this.tone(220,.3,'sawtooth',.1); this.tone(160,.35,'sawtooth',.08,.12); },
  tick(){ this.tone(1200,.05,'square',.05); },
  coin(){ this.tone(1320,.08,'square',.07); this.tone(1760,.16,'square',.07,.07); },
  win(){ [523,659,784,1046].forEach((f,i)=>this.tone(f,.35,'triangle',.18,i*.12)); }
};
function vibrate(p){ try{ navigator.vibrate && navigator.vibrate(p); }catch(e){} }
let wakeLock = null;
async function keepAwake(on){ try{ if(on && 'wakeLock' in navigator){ wakeLock = await navigator.wakeLock.request('screen'); } else if(!on && wakeLock){ wakeLock.release(); wakeLock=null; } }catch(e){} }
document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState==='visible' && (H||C)) keepAwake(true); });

/* ====================== canciones y mazos ====================== */
const BANK = (window.SONGS||[]).map(r => ({id:'b'+hash(norm(r[2])+'|'+norm(r[3])), y:r[0], o:r[1], a:r[2], t:r[3]}));
const SRC_NAMES = {c:'Chile', l:'Latinas', i:'Internacionales'};
function getPls(){ return LS.get('pls', []); }
function savePls(p){ LS.set('pls', p); }
function songPool(set){
  let pool = BANK.filter(s => set.src[s.o]);
  getPls().forEach(p => { if(set.pls.includes(p.id)) pool = pool.concat(p.songs.filter(s=>s.y)); });
  pool = pool.filter(s => s.y >= set.from && s.y <= set.to + 9);
  const seenK = new Set(), out = [];   // sin duplicados entre mazos
  pool.forEach(s => { const k = norm(firstArtist(s.a))+'|'+norm(stripTitle(s.t)); if(!seenK.has(k)){ seenK.add(k); out.push(s); } });
  return out;
}
/* historial: cada canción que sonó queda marcada con fecha, en todos los equipos de la sala */
let seen = LS.get('seen', {});
function markSeen(ids, t){ ids.forEach(id => { seen[id] = t||Date.now(); }); LS.set('seen', seen); }
function recentSeen(){ const lim = Date.now()-400*864e5, o={}; for(const k in seen) if(seen[k]>lim) o[k]=seen[k]; return o; }

/* ====================== JSONP (iTunes y Deezer no permiten fetch directo) ====================== */
function jsonp(url, ms){
  return new Promise((res, rej) => {
    const cb = 'jp'+Date.now().toString(36)+Math.random().toString(36).slice(2,7), s = document.createElement('script');
    const done = () => { delete window[cb]; s.remove(); clearTimeout(t); };
    const t = setTimeout(()=>{ done(); rej(new Error('timeout')); }, ms||9000);
    window[cb] = d => { done(); res(d); };
    s.onerror = () => { done(); rej(new Error('red')); };
    s.src = url + (url.includes('?')?'&':'?') + 'callback=' + cb;
    document.head.appendChild(s);
  });
}
function matchScore(song, rt, ra){
  const T = norm(stripTitle(song.t)), A = norm(firstArtist(song.a)), t = norm(stripTitle(rt)), a = norm(ra);
  if(/karaoke|instrumental|tribute|cover|8 bit|lullaby|cancion de cuna|piano version/.test(t+' '+a)) return -9;
  let s = 0;
  if(t === T) s += 3; else if(t.startsWith(T) || T.startsWith(t)) s += 2; else if(t.includes(T) || T.includes(t)) s += 1;
  if(a === A || a.includes(A) || A.includes(a)) s += 3; else if(A.split(' ').some(w => w.length>3 && a.includes(w))) s += 1;
  if(/\blive\b|en vivo|en directo|remix/.test(t) && !/live|vivo|remix/.test(T)) s -= 1;
  return s;
}
const RES = LS.get('res', {});   // caché de canciones ya encontradas
function saveRes(){ LS.set('res', RES); }
async function findClip(song){
  const k = 'c:'+song.id; if(RES[k] !== undefined) return RES[k];
  const term = encodeURIComponent(firstArtist(song.a)+' '+stripTitle(song.t));
  let best = null, bs = 3;
  for(const cc of ['CL','US']){
    try{
      const d = await jsonp(`https://itunes.apple.com/search?term=${term}&media=music&entity=song&limit=15&country=${cc}`);
      (d.results||[]).forEach(r => { if(!r.previewUrl) return; const s = matchScore(song, r.trackName, r.artistName); if(s > bs){ bs = s; best = {url:r.previewUrl, art:(r.artworkUrl100||'').replace('100x100','400x400')}; } });
      if(best) break;
    }catch(e){}
  }
  if(!best){
    try{
      const q = encodeURIComponent(`artist:"${firstArtist(song.a)}" track:"${stripTitle(song.t)}"`);
      const d = await jsonp(`https://api.deezer.com/search?q=${q}&limit=10&output=jsonp`);
      (d.data||[]).forEach(r => { if(!r.preview) return; const s = matchScore(song, r.title, r.artist && r.artist.name); if(s > bs){ bs = s; best = {url:r.preview, art:r.album && r.album.cover_medium}; } });
    }catch(e){}
  }
  RES[k] = best; saveRes(); return best;
}

/* ====================== Spotify (PKCE, sin servidor) ====================== */
const SP = {
  get cid(){ return LS.get('spcid',''); },
  get tok(){ return LS.get('sptok', null); },
  redirect(){ return location.origin + location.pathname; },
  b64(buf){ return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); },
  async login(){
    if(!this.cid){ toast('Primero pega el Client ID de tu app de Spotify'); return; }
    const v = this.b64(crypto.getRandomValues(new Uint8Array(48)));
    const ch = this.b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
    LS.set('spver', v);
    const p = new URLSearchParams({client_id:this.cid, response_type:'code', redirect_uri:this.redirect(), code_challenge_method:'S256', code_challenge:ch,
      scope:'user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative'});
    location.href = 'https://accounts.spotify.com/authorize?'+p;
  },
  async handleRedirect(){
    const q = new URLSearchParams(location.search);
    if(!q.get('code') && !q.get('error')) return false;
    history.replaceState(null, '', this.redirect());
    if(q.get('error')){ toast('Spotify no autorizó la conexión'); return true; }
    try{
      const r = await fetch('https://accounts.spotify.com/api/token', {method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({client_id:this.cid, grant_type:'authorization_code', code:q.get('code'), redirect_uri:this.redirect(), code_verifier:LS.get('spver','')})});
      const j = await r.json(); if(!r.ok) throw new Error(j.error_description||j.error);
      LS.set('sptok', {a:j.access_token, r:j.refresh_token, exp:Date.now()+j.expires_in*1000}); LS.del('spver');
      try{ const me = await this.api('/me'); LS.set('spme', me.display_name||me.id); }catch(e){}
      toast('Spotify conectado');
    }catch(e){ toast('No se pudo conectar Spotify: '+e.message, 4500); }
    return true;
  },
  async access(){
    const t = this.tok; if(!t) return null;
    if(Date.now() < t.exp - 60000) return t.a;
    const r = await fetch('https://accounts.spotify.com/api/token', {method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({client_id:this.cid, grant_type:'refresh_token', refresh_token:t.r})});
    const j = await r.json();
    if(!r.ok){ this.logout(); throw Object.assign(new Error('La sesión de Spotify venció. Vuelve a conectar en Ajustes.'), {status:401}); }
    LS.set('sptok', {a:j.access_token, r:j.refresh_token||t.r, exp:Date.now()+j.expires_in*1000});
    return j.access_token;
  },
  async api(path, opt){
    const a = await this.access(); if(!a) throw Object.assign(new Error('Spotify no está conectado'), {status:401});
    const r = await fetch('https://api.spotify.com/v1'+path, Object.assign({}, opt, {headers:{Authorization:'Bearer '+a, 'Content-Type':'application/json'}}));
    if(r.status === 204) return null;
    let j = null; try{ j = await r.json(); }catch(e){}
    if(!r.ok){ const er = (j && j.error) || {}; throw Object.assign(new Error(er.message || ('Error '+r.status)), {status:r.status, reason:er.reason}); }
    return j;
  },
  logout(){ LS.del('sptok'); LS.del('spme'); },
  async devices(){ const j = await this.api('/me/player/devices'); return (j && j.devices) || []; },
  async play(uri, dev, pos){ return this.api('/me/player/play'+(dev?'?device_id='+encodeURIComponent(dev):''), {method:'PUT', body:JSON.stringify({uris:[uri], position_ms:pos||0})}); },
  async pause(){ try{ await this.api('/me/player/pause', {method:'PUT'}); }catch(e){} },
  async resume(){ return this.api('/me/player/play', {method:'PUT'}); },
  async seek(ms){ return this.api('/me/player/seek?position_ms='+(ms|0), {method:'PUT'}); },
  async find(song){
    const k = 's:'+song.id; if(song.uri) return {uri:song.uri, art:song.art}; if(RES[k] !== undefined) return RES[k];
    let best = null, bs = 3;
    const qs = [`track:${stripTitle(song.t)} artist:${firstArtist(song.a)}`, `${firstArtist(song.a)} ${stripTitle(song.t)}`];
    for(const q of qs){
      const j = await this.api('/search?type=track&limit=10&q='+encodeURIComponent(q));
      ((j && j.tracks && j.tracks.items)||[]).forEach(tr => { const s = matchScore(song, tr.name, tr.artists.map(a=>a.name).join(' ')); if(s > bs){ bs = s; best = {uri:tr.uri, art:(tr.album.images[1]||tr.album.images[0]||{}).url}; } });
      if(best) break;
    }
    RES[k] = best; saveRes(); return best;
  }
};

/* ====================== audio del anfitrión ====================== */
const AU = {
  el: new Audio(), playing:false, song:null, kind:null, art:null, startAt:0,
  unlock(){ SFX.init(); try{ this.el.muted = true; this.el.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='; const p = this.el.play(); p && p.then(()=>{ this.el.pause(); this.el.muted=false; }).catch(()=>{ this.el.muted=false; }); }catch(e){} },
  /* busca y hace sonar la canción; devuelve true si sonó */
  async play(song, set){
    this.stop(); this.song = song; this.art = song.art||null;
    if(set.audio === 'spotify'){
      const r = await SP.find(song); if(!r) throw Object.assign(new Error('nf'), {nf:true});
      this.art = r.art || this.art;
      const pos = set.startAt === 'coro' ? 40000 + Math.random()*15000 : 0;
      try{ await SP.play(r.uri, set.dev, pos); }
      catch(e){ if(e.status === 404 && set.dev){ await SP.play(r.uri, null, pos); } else throw e; }
      this.kind = 'spotify'; this.playing = true; this.startAt = pos; return true;
    }
    const c = await findClip(song); if(!c) throw Object.assign(new Error('nf'), {nf:true});
    this.art = c.art || this.art; this.kind = 'clip';
    this.el.src = c.url; this.el.currentTime = 0;
    try{ await this.el.play(); this.playing = true; }catch(e){ this.playing = false; throw Object.assign(new Error('gesture'), {gesture:true}); }
    return true;
  },
  async toggle(){
    if(this.kind === 'spotify'){ if(this.playing){ await SP.pause(); this.playing=false; } else { await SP.resume(); this.playing=true; } }
    else if(this.kind === 'clip'){ if(this.el.paused){ await this.el.play(); this.playing=true; } else { this.el.pause(); this.playing=false; } }
  },
  async restart(){
    if(this.kind === 'spotify'){ await SP.seek(this.startAt); if(!this.playing){ await SP.resume(); this.playing=true; } }
    else if(this.kind === 'clip'){ this.el.currentTime = 0; await this.el.play(); this.playing = true; }
  },
  stop(){ if(this.kind === 'spotify' && this.playing) SP.pause(); try{ this.el.pause(); }catch(e){} this.playing = false; this.kind = null; }
};
AU.el.addEventListener('ended', ()=>{ AU.playing=false; if(H) render(viewFor(HOST)); });

/* ====================== transporte (igual que El Rosco) ====================== */
const TEST_BC = /[?&]bc=1/.test(location.search);
const PREFIX = 'rebobina-pm-';
const PEER_OPTS = {debug:0, config:{iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:global.stun.twilio.com:3478'}]}};
const SIM_BP = /[?&]ser=bp/.test(location.search);
const simBP = o => JSON.parse(JSON.stringify(o, (k,v) => v === undefined ? null : v));
function mkConn(send){ const w = {send, _d:null, _c:null, onData(f){ w._d=f; }, onClose(f){ w._c=f; }, close(){}}; return w; }
function wrapPeer(c){
  const w = mkConn(o => { try{ if(c.open) c.send(o); }catch(e){} });
  c.on('data', d => w._d && w._d(d)); const cl = () => { if(!w.closed){ w.closed = true; w._c && w._c(); } };
  c.on('close', cl); c.on('error', cl); w.close = () => { try{ c.close(); }catch(e){} }; return w;
}
function hostListen(code, h){
  if(TEST_BC){
    const ch = new BroadcastChannel('rb-'+code), conns = {};
    ch.onmessage = e => { const m = e.data; if(m.to !== 'host') return;
      if(m.k==='hi'){ const w = mkConn(o=>ch.postMessage({to:m.from,k:'d',d:SIM_BP?simBP(o):o})); conns[m.from]=w; ch.postMessage({to:m.from,k:'ok'}); h.join(w); }
      else if(m.k==='d'){ const w = conns[m.from]; w && w._d && w._d(m.d); }
      else if(m.k==='bye'){ const w = conns[m.from]; w && w._c && w._c(); } };
    setTimeout(()=>h.ready(), 20); return {destroy(){ ch.close(); }};
  }
  if(!window.Peer){ setTimeout(()=>h.error({type:'nolib'}), 10); return {destroy(){}}; }
  const peer = new Peer(PREFIX+code.toLowerCase(), PEER_OPTS);
  peer.on('open', ()=>h.ready()); peer.on('error', e=>h.error(e));
  peer.on('connection', c => { const w = wrapPeer(c); c.on('open', ()=>h.join(w)); });
  peer.on('disconnected', ()=>{ setTimeout(()=>{ try{ if(!peer.destroyed) peer.reconnect(); }catch(e){} }, 1500); });
  return {destroy(){ try{ peer.destroy(); }catch(e){} }};
}
function clientConnect(code, h){
  if(TEST_BC){
    const id = 'c'+Math.random().toString(36).slice(2,9), ch = new BroadcastChannel('rb-'+code);
    const w = mkConn(o=>ch.postMessage({to:'host',from:id,k:'d',d:SIM_BP?simBP(o):o}));
    ch.onmessage = e => { const m = e.data; if(m.to !== id) return; if(m.k==='ok') h.open(w); else if(m.k==='d') w._d && w._d(m.d); };
    ch.postMessage({to:'host',from:id,k:'hi'});
    return {destroy(){ ch.postMessage({to:'host',from:id,k:'bye'}); ch.close(); }};
  }
  if(!window.Peer){ setTimeout(()=>h.error({type:'nolib'}), 10); return {destroy(){}}; }
  const peer = new Peer(PEER_OPTS); let opened = false;
  peer.on('open', ()=>{ const c = peer.connect(PREFIX+code.toLowerCase(), {reliable:true, serialization:'json'}); const w = wrapPeer(c);
    c.on('open', ()=>{ opened = true; h.open(w); }); c.on('close', ()=>{ if(opened) h.lost && h.lost(); });
    setTimeout(()=>{ if(!opened) h.error({type:'timeout'}); }, 15000); });
  peer.on('error', e => { if(!opened) h.error(e); });
  return {destroy(){ try{ peer.destroy(); }catch(e){} }};
}
const newCode = () => Array.from({length:4}, ()=>'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.random()*23|0]).join('');
const myPid = () => { const tp = TEST_BC && new URLSearchParams(location.search).get('pid'); if(tp) return tp; let p = LS.get('pid',''); if(!p){ p = 'p'+Math.random().toString(36).slice(2,10); LS.set('pid', p); } return p; };

/* ====================== ANFITRIÓN ====================== */
const HOST = 'host';
let H = null;
const DEF_SET = {mode:'turnos', goal:10, secs:45, tokens:2, quiz:true, audio:'clip', startAt:'inicio', src:{c:true,l:true,i:true}, pls:[], from:1950, to:2020, dev:null, devName:''};
function hostCreate(){
  const name = ($('#c-name').value||'').trim() || 'Anfitrión'; LS.set('name', name);
  const set = Object.assign({}, DEF_SET, LS.get('set', {}));
  set.pls = set.pls.filter(id => getPls().some(p=>p.id===id));
  if(set.audio === 'spotify' && !SP.tok) set.audio = 'clip';
  AU.unlock(); keepAwake(true);
  const code = newCode();
  H = {code, players:[], phase:'lobby', set, timers:[], k:0, hostPlays:$('#c-plays').classList.contains('on'), seenExt:{}};
  H.players.push(newPlayer(HOST, name, null)); H.players[0].spec = !H.hostPlays;
  H.net = hostListen(code, {
    ready(){ show('game'); push(); },
    error(e){
      if(e && e.type === 'unavailable-id'){ H.net.destroy(); H = null; return hostCreate(); }
      toast(e && e.type === 'nolib' ? 'Sin internet: no se puede crear la sala' : 'Error de conexión ('+(e&&e.type||'?')+')', 4000);
      if(H && H.phase === 'lobby' && !H.players.some(p=>p.conn)) hostClose();
    },
    join(conn){
      let pid = null;
      conn.onData(m => {
        if(!H || !m) return;
        if(m.t === 'hola'){ pid = m.pid; if(m.seen) for(const k in m.seen){ if(!(H.seenExt[k] >= m.seen[k])) H.seenExt[k] = m.seen[k]; } hJoin(pid, m.name, m.tv, conn); }
        else if(pid) hAct(pid, m);
      });
      conn.onClose(() => { const p = H && H.players.find(x=>x.pid===pid && x.conn===conn); if(p){ p.online = false; p.conn = null; push(); hCheckAll(); } });
    }
  });
}
function newPlayer(pid, name, conn){ return {pid, name, conn, online:true, spec:false, tv:false, tl:[], tokens:0}; }
function hJoin(pid, name, tv, conn){
  let p = H.players.find(x=>x.pid===pid);
  if(p){ p.conn = conn; p.online = true; }
  else {
    name = (name||'Jugador').trim().slice(0,14) || 'Jugador'; let n = name, i = 2;
    while(H.players.some(x=>x.name.toLowerCase()===n.toLowerCase())) n = name+' '+(i++);
    p = newPlayer(pid, n, conn); p.tv = !!tv; p.spec = !!tv || H.phase !== 'lobby'; H.players.push(p);
    if(H.phase === 'lobby') SFX.coin();
  }
  push();
}
const plays = p => p && !p.spec;
const playing = () => H.players.filter(p => plays(p));
function clearTimers(){ H.timers.forEach(t=>clearTimeout(t)); H.timers = []; }
const later = (f, ms) => { const t = setTimeout(()=>{ if(H) f(); }, ms); H.timers.push(t); };
function hostClose(){ if(!H) return; clearTimers(); AU.stop(); H.players.forEach(p=>{ if(p.conn){ p.conn.send({t:'bye'}); setTimeout(()=>p.conn && p.conn.close(), 300); } }); const n = H.net; H = null; setTimeout(()=>n.destroy(), 400); keepAwake(false); show('home'); }

/* --- mazo --- */
function buildDeck(){
  const pool = songPool(H.set), all = Object.assign({}, H.seenExt, seen);
  const fresh = shuffle(pool.filter(s => !all[s.id]));
  const old = shuffle(pool.filter(s => all[s.id])).sort((a,b)=>all[a.id]-all[b.id]);
  return fresh.concat(old);
}
function draw(){ if(H.nextSong){ const s = H.nextSong; H.nextSong = null; return s; } return H.deck.shift() || null; }
function prefetch(){
  if(H.nextSong || !H.deck.length) return;
  H.nextSong = H.deck.shift();
  const s = H.nextSong;
  (H.set.audio === 'spotify' ? SP.find(s) : findClip(s)).catch(()=>{});
}

/* --- inicio de partida --- */
function hStart(){
  const ps = H.players.filter(p => p.online && !p.tv && (p.pid !== HOST || H.hostPlays));
  if(!ps.length){ toast('Todavía no hay jugadores'); return; }
  H.players.forEach(p => { p.spec = !ps.includes(p); p.tl = []; p.tokens = H.set.tokens; });
  H.deck = buildDeck(); H.nextSong = null;
  const need = ps.length * (H.set.goal + 4);
  if(H.deck.length < ps.length + 5){ toast('El mazo tiene muy pocas canciones para estos filtros'); return; }
  if(H.deck.length < need) toast(`Ojo: el mazo tiene ${H.deck.length} canciones; puede acabarse antes de la meta`, 4000);
  ps.forEach(p => { p.tl = [H.deck.shift()]; });
  hMarkSeen(ps.map(p=>p.tl[0].id));
  H.order = shuffle(ps.map(p=>p.pid)); H.ti = 0; H.round = 0;
  LS.set('set', H.set); AU.unlock(); SFX.init();
  hNextSong(false);
}
function hMarkSeen(ids){ const t = Date.now(); markSeen(ids, t); H.players.forEach(p => { if(p.conn && p.online) p.conn.send({t:'seen', ids, at:t}); }); }
function curTurn(){ // siguiente jugador conectado
  for(let i=0;i<H.order.length;i++){ const pid = H.order[(H.ti+i) % H.order.length], p = H.players.find(x=>x.pid===pid); if(p && p.online && plays(p)){ H.ti = (H.ti+i) % H.order.length; return pid; } }
  return H.order[H.ti % H.order.length];
}
async function hNextSong(sameTurn, tries){
  clearTimers(); tries = tries||0;
  const song = draw();
  if(!song){ toast('Se acabó el mazo'); return hEnd(); }
  H.k++;
  const turn = H.set.mode === 'turnos' ? (sameTurn && H.cur ? H.cur.turn : curTurn()) : null;
  H.cur = {k:H.k, song, turn, by:{}, tent:{}, at:{}, chal:[], passed:{}, quiz:{}, quizOpts:quizFor(song)};
  H.phase = 'loading'; H.audioErr = null; push();
  const k = H.k;
  try{
    await AU.play(song, H.set);
    if(!H || H.k !== k) return;
    hBegin();
  }catch(e){
    if(!H || H.k !== k) return;
    if(e.nf && tries < 6){ H.k++; return hNextSong(true, tries+1); }   // no está en el catálogo: otra
    if(e.gesture){ H.audioErr = 'gesture'; push(); return; }
    H.audioErr = e.status === 404 ? 'nodev' : (e.status === 403 ? 'premium' : (e.message||'error')); push();
  }
}
function hBegin(){
  H.phase = 'place'; H.audioErr = null; H.cur.deadline = Date.now() + H.set.secs*1000;
  hMarkSeen([H.cur.song.id]);
  later(hTimeUp, H.set.secs*1000 + 300);
  prefetch(); push();
}
function quizFor(song){
  const A = norm(firstArtist(song.a));
  const near = shuffle(BANK.filter(s => norm(firstArtist(s.a)) !== A && Math.abs(s.y - song.y) <= 12 && (s.o === song.o || (s.o !== 'i') === (song.o !== 'i'))));
  const opts = [song.a]; const used = new Set([A]);
  for(const s of near.concat(shuffle(BANK))){ const n = norm(firstArtist(s.a)); if(!used.has(n)){ used.add(n); opts.push(s.a); } if(opts.length === 4) break; }
  return shuffle(opts);
}
const okSlot = (tl, slot, y) => slot != null && slot >= 0 && slot <= tl.length && (slot === 0 || tl[slot-1].y <= y) && (slot === tl.length || tl[slot].y >= y);
const insertSorted = (tl, s) => { let i = 0; while(i < tl.length && tl[i].y <= s.y) i++; tl.splice(i, 0, s); };
function turnPlayer(){ return H.players.find(p=>p.pid===H.cur.turn); }

/* --- acciones (del anfitrión y de los jugadores) --- */
function hAct(pid, m){
  if(!H) return;
  const p = H.players.find(x=>x.pid===pid), c = H.cur;
  const isHost = pid === HOST;
  switch(m.t){
    case 'place': {
      if(H.phase !== 'place' || !plays(p) || !c) return;
      const mine = H.set.mode === 'todos' ? p : (c.turn === pid ? p : null); if(!mine) return;
      if(c.by[pid] !== undefined) return;
      const slot = m.slot|0; if(slot < 0 || slot > p.tl.length) return;
      c.by[pid] = slot; c.at[pid] = Date.now();
      if(H.set.mode === 'turnos') return hAfterPlace();
      push(); return hCheckAll();
    }
    case 'sel': {
      if(H.phase !== 'place' || !plays(p) || !c || c.by[pid] !== undefined) return;
      const slot = m.slot|0; if(slot >= 0 && slot <= p.tl.length) c.tent[pid] = slot; return;
    }
    case 'quiz': {
      if(!H.set.quiz || !c || !plays(p) || !['place','challenge'].includes(H.phase) || c.quiz[pid] !== undefined) return;
      c.quiz[pid] = m.i|0; push(); return;
    }
    case 'chal': {
      if(H.phase !== 'challenge' || !plays(p) || pid === c.turn || p.tokens < 1 || c.passed[pid] || c.chal.some(x=>x.pid===pid)) return;
      const tl = turnPlayer().tl, slot = m.slot|0;
      if(slot < 0 || slot > tl.length || slot === c.by[c.turn] || c.chal.some(x=>x.slot===slot)) return;
      p.tokens--; c.chal.push({pid, slot}); SFX.coin(); push(); return hCheckAll();
    }
    case 'pass': { if(H.phase !== 'challenge' || !c) return; c.passed[pid] = true; push(); return hCheckAll(); }
    case 'skip': {
      if(H.phase !== 'place' || H.set.mode !== 'turnos' || c.turn !== pid || p.tokens < 1 || c.by[pid] !== undefined) return;
      p.tokens--; SFX.coin(); return hNextSong(true);
    }
  }
  if(!isHost) return;
  switch(m.t){
    case 'start': return hStart();
    case 'next': return H.phase === 'reveal' ? (H.cur.winners && H.cur.winners.length ? hEnd() : hNextSong(false)) : null;
    case 'lobby': { clearTimers(); AU.stop(); H.phase = 'lobby'; H.cur = null; H.players = H.players.filter(x=>x.online || x.pid===HOST); H.players.forEach(x=>{ x.spec = x.tv || (x.pid===HOST && !H.hostPlays); x.tl=[]; }); return push(); }
    case 'retry': return H.phase === 'loading' ? (H.audioErr === 'gesture' ? AU.el.play().then(()=>{ AU.playing = true; hBegin(); }).catch(()=>toast('Toca de nuevo para que suene')) : (H.deck.unshift(H.cur.song), H.k++, hNextSong(true))) : null;
    case 'clips': { H.set.audio = 'clip'; H.deck.unshift(H.cur.song); H.k++; return hNextSong(true); }
    case 'swap': { if(!['loading','place'].includes(H.phase)) return; H.k++; return hNextSong(true); }
    case 'end': return hEnd();
  }
}
function hAfterPlace(){
  clearTimers();
  const c = H.cur, eligible = playing().filter(p => p.pid !== c.turn && p.online && p.tokens > 0);
  if(!eligible.length) return hReveal();
  H.phase = 'challenge'; c.deadline = Date.now() + 15000; later(hReveal, 15300); push();
}
function hTimeUp(){
  if(H.phase !== 'place') return;
  const c = H.cur;
  if(H.set.mode === 'turnos'){ if(c.by[c.turn] === undefined) c.by[c.turn] = c.tent[c.turn] ?? null; return hAfterPlace(); }
  playing().forEach(p => { if(c.by[p.pid] === undefined && c.tent[p.pid] !== undefined) c.by[p.pid] = c.tent[p.pid]; });
  hReveal();
}
function hCheckAll(){
  if(!H || !H.cur) return;
  const c = H.cur, act = playing().filter(p=>p.online);
  if(H.phase === 'place' && H.set.mode === 'todos' && act.every(p => c.by[p.pid] !== undefined)) return hReveal();
  if(H.phase === 'challenge' && act.filter(p => p.pid !== c.turn && p.tokens > 0 && !c.chal.some(x=>x.pid===p.pid)).every(p => c.passed[p.pid])) return hReveal();
}
function hReveal(){
  if(!['place','challenge'].includes(H.phase)) return;
  clearTimers();
  const c = H.cur, s = c.song, res = {ok:{}, got:[], quizOk:[]};
  if(H.set.mode === 'turnos'){
    const tp = turnPlayer(), tl = tp.tl;
    res.ok[tp.pid] = okSlot(tl, c.by[tp.pid], s.y);
    c.chal.forEach(x => { res.ok[x.pid] = okSlot(tl, x.slot, s.y); });
    res.correct = (() => { let i = 0; while(i < tl.length && tl[i].y <= s.y) i++; return i; })();
    if(res.ok[tp.pid]) res.got.push(tp.pid);
    else { const w = c.chal.find(x => res.ok[x.pid]); if(w) { res.got.push(w.pid); res.stolen = true; } }
    H.ti = (H.ti + 1) % H.order.length;
  } else {
    playing().forEach(p => { if(c.by[p.pid] !== undefined){ res.ok[p.pid] = okSlot(p.tl, c.by[p.pid], s.y); if(res.ok[p.pid]) res.got.push(p.pid); } });
  }
  res.prevTl = {}; playing().forEach(p => { res.prevTl[p.pid] = p.tl.slice(); });
  res.got.forEach(pid => insertSorted(H.players.find(x=>x.pid===pid).tl, s));
  if(H.set.quiz) playing().forEach(p => { const i = c.quiz[p.pid]; if(i !== undefined && c.quizOpts[i] === s.a){ res.quizOk.push(p.pid); p.tokens = Math.min(5, p.tokens + 1); } });
  c.res = res; c.art = AU.art; H.phase = 'reveal';
  c.winners = playing().filter(p => p.tl.length >= H.set.goal).map(p=>p.pid);
  push();
  H.players.forEach(p => { if(!plays(p)) return; const good = res.got.includes(p.pid); const tried = res.ok[p.pid] !== undefined;
    if(p.pid === HOST){ if(good) SFX.ok(); else if(tried) SFX.bad(); } else if(p.conn) p.conn.send({t:'fx', s: good ? 'ok' : tried ? 'bad' : null}); });
}
function hEnd(){
  clearTimers(); AU.stop(); H.phase = 'end';
  H.rank = playing().map(p => ({pid:p.pid, name:p.name, n:p.tl.length, tokens:p.tokens})).sort((a,b) => b.n - a.n || b.tokens - a.tokens);
  push();
  if(H.players.find(x=>x.pid===HOST)) SFX.win();
  H.players.forEach(p => { if(p.conn) p.conn.send({t:'fx', s:'win'}); });
}
const pubCard = s => ({id:s.id, y:s.y, t:s.t, a:s.a});
function viewFor(pid){
  const p = H.players.find(x=>x.pid===pid), c = H.cur, ph = H.phase;
  const v = {code:H.code, phase:ph, k:H.k, isHost:pid===HOST, at:Date.now(),
    me: p ? {pid, name:p.name, tokens:p.tokens, plays:plays(p), tv:p.tv} : null,
    set:{mode:H.set.mode, goal:H.set.goal, secs:H.set.secs, quiz:H.set.quiz, tokens:H.set.tokens, audio:H.set.audio},
    players:H.players.filter(x => !x.tv && (plays(x) || ph === 'lobby')).map(x => ({pid:x.pid, name:x.name, online:x.online, tokens:x.tokens, plays:plays(x), host:x.pid===HOST, tl:x.tl.map(pubCard)}))};
  if(c && ['loading','place','challenge','reveal'].includes(ph)){
    const cv = v.cur = {turn:c.turn, left:c.deadline ? c.deadline - Date.now() : null, total:ph==='challenge' ? 15000 : H.set.secs*1000,
      placed:Object.keys(c.by).filter(k=>c.by[k]!=null), mine:c.by[pid] ?? null, quiz:H.set.quiz ? {opts:c.quizOpts, my:c.quiz[pid] ?? null} : null,
      chal:c.chal.map(x=>({pid:x.pid, slot:x.slot})), passed:!!c.passed[pid]};
    if(H.set.mode === 'turnos' && ph !== 'place') cv.turnSlot = c.by[c.turn];
    if(ph === 'reveal'){ cv.song = Object.assign(pubCard(c.song), {art:c.art}); cv.res = {ok:c.res.ok, got:c.res.got, quizOk:c.res.quizOk, stolen:!!c.res.stolen, correct:c.res.correct, prevTl:Object.fromEntries(Object.entries(c.res.prevTl).map(([k,t])=>[k,t.map(pubCard)])), by:c.by}; cv.answer = c.song.a; cv.winners = c.winners; }
  }
  if(ph === 'end') v.rank = H.rank;
  if(pid === HOST){ v.audio = {err:H.audioErr, playing:AU.playing, kind:AU.kind}; v.deckLeft = H.deck ? H.deck.length : 0; v.hostPlays = H.hostPlays; v.lobbySet = H.set; }
  return v;
}
function push(){
  if(!H) return;
  H.players.forEach(p => { if(p.pid !== HOST && p.conn && p.online) p.conn.send({t:'v', v:viewFor(p.pid)}); });
  render(viewFor(HOST));
}

/* ====================== CLIENTE ====================== */
let C = null;
function clientJoin(code, name, tv){
  code = (code||'').toUpperCase().replace(/[^A-Z]/g,'');
  if(code.length !== 4){ toast('El código tiene 4 letras'); return; }
  LS.set('name', name); SFX.init(); keepAwake(true);
  C = {code, name, tv, tries:0, view:null};
  connectC();
  render(null);
  show('game');
}
function connectC(){
  if(!C) return;
  C.net = clientConnect(C.code, {
    open(conn){ if(!C) return; C.conn = conn; C.tries = 0; C.lost = false;
      conn.send({t:'hola', pid:myPid(), name:C.name, tv:C.tv, seen:recentSeen()});
      conn.onData(m => { if(!C) return;
        if(m.t === 'v'){ C.view = m.v; C.recvAt = Date.now(); render(m.v); }
        else if(m.t === 'seen') markSeen(m.ids, m.at);
        else if(m.t === 'fx'){ if(m.s && SFX[m.s]){ SFX[m.s](); vibrate(m.s === 'ok' ? [40,40,80] : m.s === 'bad' ? 200 : 0); } }
        else if(m.t === 'bye'){ C.bye = true; toast('El anfitrión cerró la sala'); leaveC(); } });
      conn.onClose(() => lostC()); render(C.view); },
    lost(){ lostC(); },
    error(e){ if(!C) return; if(C.view){ lostC(); return; }
      toast(e && e.type === 'peer-unavailable' ? 'No existe una sala con ese código' : e && e.type === 'nolib' ? 'Sin internet' : 'No se pudo conectar ('+(e&&e.type||'?')+')', 4000); leaveC(); }
  });
}
function lostC(){
  if(!C || C.bye || C.retrying) return;
  C.lost = true; C.retrying = true; render(C.view);
  setTimeout(() => { if(!C) return; C.retrying = false; C.tries++; if(C.tries > 30){ toast('Se perdió la conexión con la sala'); return leaveC(); } try{ C.net && C.net.destroy(); }catch(e){} connectC(); }, 2500);
}
function leaveC(){ if(!C) return; const n = C.net; C = null; try{ n && n.destroy(); }catch(e){} keepAwake(false); show('home'); }
function send(m){ if(H) hAct(HOST, m); else if(C && C.conn) C.conn.send(m); }

/* ====================== RENDER DEL JUEGO ====================== */
const UI = {k:-1, sel:null, fxK:-1, revK:-1};
function afterFx(v){
  const cur = v.cur, me = v.me || {};
  // aviso de turno cuando arranca cada canción
  if(v.phase === 'place' && cur && UI.fxK !== v.k){
    UI.fxK = v.k;
    if(v.set.mode === 'turnos'){ const tp = v.players.find(p=>p.pid===cur.turn), mine = tp && isMe(v, tp.pid);
      turnFx(mine ? 'Te toca' : 'Turno de', mine ? '¡Tu turno!' : tp ? tp.name : '', mine ? 'var(--sun)' : AVC[Math.max(0, v.players.indexOf(tp)) % AVC.length]);
      if(mine) vibrate([30,60,30]); }
    else turnFx('Suena la canción', '¡Todos a la vez!', 'var(--mint)');
  }
  // año que corre como odómetro en el revelado
  if(v.phase === 'reveal' && UI.revK !== v.k){
    UI.revK = v.k; const el = document.querySelector('[data-odo]');
    if(el && !matchMedia('(prefers-reduced-motion: reduce)').matches){ const y = +el.dataset.odo, y0 = Math.max(1950, y - 40), t0 = performance.now(), D = 900;
      (function step(t){ const p = Math.min(1, (t - t0)/D), e = 1 - Math.pow(1-p, 3); el.textContent = Math.round(y0 + (y - y0)*e); if(p < 1) requestAnimationFrame(step); })(t0); }
    if(me.plays && cur.res.got.includes(me.pid)) confetti(60);
  }
}
let turnT;
function turnFx(t1, t2, col){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const o = $('#turnfx'); o.classList.remove('on'); void o.offsetWidth;
  o.style.setProperty('--c', col); o.querySelector('.t1').textContent = t1; o.querySelector('.t2').textContent = t2;
  o.querySelectorAll('*').forEach(e => { e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; });
  o.classList.add('on'); clearTimeout(turnT); turnT = setTimeout(()=>o.classList.remove('on'), 1850);
}
function cardHTML(s, cls, st){ return `<div class="card ${cls||''}" style="--dc:${decCol(s.y)};${st||''}"><span class="st"></span><span class="yr">${s.y}</span><span class="tx"><span class="tt">${esc(s.t)}</span><span class="ar">${esc(s.a)}</span></span></div>`; }
const MYSTERY = `<div class="card mystery"><span class="st"></span><span class="yr">?</span><span class="tx"><span class="tt">La canción que suena</span><span class="ar">Ubícala aquí</span></span></div>`;
/* opts: pick (slots elegibles), sel, tags {slot: {txt, cls}}, hide (slots que no se pueden elegir), newId */
function tlHTML(tl, o){
  o = o || {}; let h = '<div class="tl">';
  for(let i=0;i<=tl.length;i++){
    if(o.sel === i) h += `<div class="slot"></div>${MYSTERY}`;
    else if(o.tags && o.tags[i]) h += `<div class="slot tag ${o.tags[i].cls||''}"><span class="sl">${o.tags[i].txt}</span></div>`;
    else if(o.pick && !(o.hide||[]).includes(i)) h += `<div class="slot sel-able" data-slot="${i}" role="button" tabindex="0" aria-label="Ubicar aquí"><span class="sl">${ic('here')}${i===0 && tl.length ? 'Antes de '+tl[0].y : i===tl.length && tl.length ? 'Después de '+tl[tl.length-1].y : tl.length ? 'Entre '+tl[i-1].y+' y '+tl[i].y : 'Aquí'}</span></div>`;
    else h += '<div class="slot"></div>';
    if(i < tl.length) h += cardHTML(tl[i], tl[i].id === o.newId ? 'new' : '');
  }
  return h + '</div>';
}
const tokShort = n => `<span class="tok" aria-label="${n} fichas">${Array.from({length:n},()=>'<i></i>').join('') || '<i class="x"></i>'}</span>`;
function cdHTML(){ return `<div class="cd" id="cd"><svg viewBox="0 0 54 54"><circle class="bg" cx="27" cy="27" r="23"/><circle class="fg" id="cdfg" cx="27" cy="27" r="23" stroke-dasharray="144.5" stroke-dashoffset="0"/></svg><span id="cdn"></span></div>`; }
let cdTimer = null, cdLast = -1;
function startCd(v){
  clearInterval(cdTimer); cdLast = -1;
  if(!v || !v.cur || v.cur.left == null || !['place','challenge'].includes(v.phase)) return;
  const end = H ? (H.cur && H.cur.deadline || Date.now()) : (C.recvAt||Date.now()) + v.cur.left, total = v.cur.total;
  const tick = () => { const el = $('#cdn'); if(!el){ clearInterval(cdTimer); return; }
    const ms = Math.max(0, end - Date.now()), s = Math.ceil(ms/1000);
    el.textContent = s; $('#cdfg').setAttribute('stroke-dashoffset', 144.5*(1 - ms/total)); $('#cd').classList.toggle('low', s <= 5);
    if(s !== cdLast && s <= 5 && s > 0 && v.me && v.me.plays) SFX.tick(); cdLast = s; };
  tick(); cdTimer = setInterval(tick, 250);
}
const pName = (v, pid) => { const p = v.players.find(x=>x.pid===pid); return p ? p.name : '?'; };
const isMe = (v, pid) => v.me && v.me.pid === pid;

function render(v){
  if(!$('#s-game').classList.contains('on') && v) show('game');
  const g = $('#game');
  if(!v){ g.innerHTML = `<div class="status"><div class="who"><h3>Conectando con la sala ${esc(C && C.code)}</h3><p>Un momento…</p></div><div class="eq"><i></i><i></i><i></i><i></i></div></div><button class="ghost" id="g-exit">Cancelar</button>`; $('#g-exit').onclick = leaveC; return; }
  if(v.k !== UI.k){ UI.k = v.k; UI.sel = null; }
  const me = v.me || {}, cur = v.cur, mine = v.players.find(p=>isMe(v,p.pid));
  const tv = isTV(v); LASTV = v;
  document.body.classList.toggle('tvmode', tv);
  if(tv){ g.innerHTML = tvHTML(v); bindGame(v); drawTvQr(v); startCd(v); if(v.phase === 'end') confetti(); afterFx(v); return; }
  let h = `<div class="gtop"><button class="icon" id="g-exit" aria-label="Salir">${ic('close')}</button><span class="code">${esc(v.code)}</span><span style="flex:1"></span>${me.plays && v.phase!=='lobby' ? tokShort(me.tokens) : ''}</div>`;
  if(C && C.lost) h += `<div class="banner">Se cortó la conexión. Reconectando…</div>`;

  if(v.phase === 'lobby') h += lobbyHTML(v);
  else if(v.phase === 'end') h += endHTML(v);
  else h += playHTML(v);

  g.innerHTML = h;
  bindGame(v);
  startCd(v);
  if(v.phase === 'end' && v.rank && v.rank[0] && isMe(v, v.rank[0].pid)) confetti();
  afterFx(v);
}

/* ====================== VISTA TELEVISOR ====================== */
let LASTV = null;
const isTV = v => !!v && ((v.me && v.me.tv) || (v.isHost && v.hostPlays === false)) && innerWidth >= 800;
let rzT; addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { if(LASTV && $('#s-game').classList.contains('on')) render(LASTV); }, 200); });
const joinURL = code => location.origin + location.pathname + '?sala=' + code;
function drawTvQr(v){
  document.querySelectorAll('[data-qr]').forEach(el => { if(el.childElementCount || !window.QRCode) return; const n = +el.dataset.qr;
    try{ new QRCode(el, {text:joinURL(v.code), width:n, height:n, correctLevel:QRCode.CorrectLevel.M}); }catch(e){} });
}
/* línea horizontal: tarjetas en fila; tags = {slot: {txt, cls}} marca huecos entre cartas */
function tlRowHTML(tl, o){
  o = o || {}; let h = '<div class="trow">';
  for(let i=0;i<=tl.length;i++){
    if(o.tags && o.tags[i]) h += `<div class="tmark ${o.tags[i].cls||''}"><span>${o.tags[i].txt}</span></div>`;
    else if(o.gaps) h += '<div class="tgap"></div>';
    if(i < tl.length){ const s = tl[i]; h += `<div class="tile ${s.id===o.newId?'new':''}" style="--dc:${decCol(s.y)}"><b>${s.y}</b><span class="tt">${esc(s.t)}</span><span class="ar">${esc(s.a)}</span></div>`; }
  }
  if(!tl.length && !(o.tags && o.tags[0])) h += '<div class="tile empty">Sin cartas</div>';
  return h + '</div>';
}
function tvBoardHTML(v){
  const goal = v.set.goal, turn = v.cur && v.cur.turn, placed = v.cur ? v.cur.placed : [];
  return `<div class="tvboard">${v.players.filter(p=>p.plays).sort((a,b)=>b.tl.length-a.tl.length).map(p => `<div class="tbp ${p.pid===turn?'turn':''} ${p.online?'':'off'}">${avHTML(p.name, v.players.indexOf(p))}<div class="nm"><b>${esc(p.name)}</b>${tokShort(p.tokens)}</div>${v.set.mode==='todos' && v.phase==='place' ? `<span class="ok-dot ${placed.includes(p.pid)?'on':''}">${ic('check')}</span>` : ''}<span class="ct">${p.tl.length}<small>/${goal}</small></span><div class="bar"><i style="width:${Math.min(100,p.tl.length/goal*100)}%"></i></div></div>`).join('')}</div>`;
}
function tvHTML(v){
  const cur = v.cur, ph = v.phase, mode = v.set.mode;
  const tp = cur && cur.turn ? v.players.find(p=>p.pid===cur.turn) : null;
  let title = '', sub = '';
  if(ph === 'lobby'){ title = 'Únete a la sala'; sub = 'Escanea el QR o entra a la app con el código'; }
  else if(ph === 'loading'){ title = 'Buscando la canción…'; sub = tp ? 'Turno de '+tp.name : 'Todos a la vez'; }
  else if(ph === 'place'){ title = mode==='turnos' ? 'Turno de '+tp.name : '¡Todos a la vez!'; sub = mode==='turnos' ? tp.name+' está ubicando la canción' : `${cur.placed.length} de ${v.players.filter(p=>p.plays&&p.online).length} ya la ubicaron`; }
  else if(ph === 'challenge'){ title = '¿Alguien desafía?'; sub = cur.turnSlot == null ? tp.name+' no alcanzó a ubicarla' : 'Quien tenga fichas puede elegir otro lugar en la línea de '+tp.name; }
  else if(ph === 'reveal'){ title = 'Era de '+cur.song.y; sub = cur.song.t+', '+cur.song.a; }
  else if(ph === 'end'){ title = 'Fin de la partida'; sub = ''; }
  let h = `<div class="tvtop"><button class="icon" id="g-exit" aria-label="Salir">${ic('close')}</button><div class="wordmark">Rebobina</div><div class="tvtitle"><h2>${esc(title)}</h2>${sub?`<p>${esc(sub)}</p>`:''}</div>${['place','challenge'].includes(ph) ? cdHTML() : ''}<div class="tvjoin"><div><span class="mut">Sala</span><b>${esc(v.code)}</b></div><div class="qrbox" data-qr="96"></div></div></div>`;
  if(C && C.lost) h += `<div class="banner">Se cortó la conexión. Reconectando…</div>`;

  if(ph === 'lobby'){
    h += `<div class="tvgrid lob"><div class="tvmain"><div class="tvhero"><div class="qrbig" data-qr="260"></div><div><p class="mut">Código de la sala</p><div class="giantcode">${esc(v.code)}</div><p class="mut">${esc(joinURL(v.code).replace(/^https?:\/\//,''))}</p></div></div>
      <div class="tvplayers">${v.players.map((p,i)=>`<div class="tvp ${p.online?'':'off'}">${avHTML(p.name,i)}<b>${esc(p.name)}</b>${p.host && !p.plays ? '<span class="mut">pone la música</span>' : ''}</div>`).join('') || '<p class="mut">Esperando jugadores…</p>'}</div></div>
      ${v.isHost ? `<div class="tvside">${hostLobbyHTML(v)}</div>` : `<div class="tvside"><div class="panel"><h3>${mode==='turnos'?'Por turnos, con desafíos':'Todos a la vez'}</h3><p class="mut">Gana quien junte ${v.set.goal} cartas. Esperando que el anfitrión empiece.</p></div></div>`}</div>`;
    return h;
  }
  if(ph === 'end'){
    const r = v.rank || [], w = r[0];
    h += `<div class="tvgrid"><div class="tvmain tvend"><svg class="i crown" viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg><p class="mut">Gana</p><div class="giantname">${esc(w?w.name:'—')}</div><p>${w?w.n+' cartas en la línea':''}</p>
      ${w ? tlRowHTML((v.players.find(p=>p.pid===w.pid)||{tl:[]}).tl) : ''}</div><div class="tvside">${tvBoardHTML(v)}${v.isHost ? `<button class="main wide" id="g-again">${ic('redo')}Otra partida con la misma sala</button>` : ''}</div></div>`;
    return h;
  }
  let main = '';
  if(ph === 'reveal'){
    const s = cur.song, r = cur.res;
    main += `<div class="tvreveal"><div class="art" ${s.art?`style="background-image:url('${esc(s.art)}')"`:''}>${s.art?'':ic('music')}</div><div><div class="giantyear" data-odo="${s.y}">${s.y}</div><div class="t">${esc(s.t)}</div><div class="a">${esc(s.a)}</div></div></div>`;
    const lines = [];
    if(mode === 'turnos'){
      lines.push([r.got.includes(tp.pid)?'ok':'bad', r.got.includes(tp.pid) ? `${tp.name} acertó y se queda con la carta` : cur.turnSlot == null ? `${tp.name} no alcanzó a ubicarla` : `${tp.name} se equivocó`]);
      cur.chal.forEach(x => lines.push([r.ok[x.pid]?'ok':'bad', r.ok[x.pid] ? `${pName(v,x.pid)} desafió bien${r.got.includes(x.pid)?' y se roba la carta':''}` : `${pName(v,x.pid)} desafió y perdió su ficha`]));
    } else v.players.filter(p=>p.plays).forEach(p => { const ok = r.ok[p.pid]; lines.push([ok?'ok':'bad', ok==null ? `${p.name} no la ubicó` : ok ? `${p.name} acertó` : `${p.name} se equivocó`]); });
    if(cur.quiz){ const who = r.quizOk.map(pid=>pName(v,pid)); lines.push([who.length?'ok':'bad', who.length ? `Adivinaron el artista: ${who.join(', ')}` : `Nadie adivinó el artista (era ${cur.answer})`]); }
    main += `<div class="res tvres">${lines.map(([c,t])=>`<div class="${c}">${ic(c==='ok'?'check':'close')}<span>${esc(t)}</span></div>`).join('')}</div>`;
    const show = mode === 'turnos' ? [r.got[0] ? v.players.find(p=>p.pid===r.got[0]) : tp] : v.players.filter(p=>p.plays);
    show.filter(Boolean).forEach(p => {
      const got = r.got.includes(p.pid), tags = {};
      if(!got){ const prev = r.prevTl[p.pid] || p.tl; let i = 0; while(i < prev.length && prev[i].y <= s.y) i++;
        const by = mode==='turnos' ? (p.pid===tp.pid ? cur.turnSlot : null) : r.by[p.pid];
        if(by != null && by !== i) tags[by] = {txt:'La puso aquí', cls:'bad'}; tags[i] = {txt:'Iba aquí', cls:'good'};
        main += `<div class="tvline"><h3>${avHTML(p.name, v.players.indexOf(p))}${esc(p.name)}</h3>${tlRowHTML(prev, {tags})}</div>`; }
      else main += `<div class="tvline"><h3>${avHTML(p.name, v.players.indexOf(p))}${esc(p.name)}</h3>${tlRowHTML(p.tl, {newId:s.id})}</div>`;
    });
  } else if(mode === 'turnos' && tp){
    const tags = {}; if(ph !== 'place' && cur.turnSlot != null) tags[cur.turnSlot] = {txt:esc(tp.name)+' la puso aquí', cls:'c'};
    (cur.chal||[]).forEach(x => tags[x.slot] = {txt:ic('swords')+esc(pName(v,x.pid)), cls:'c'});
    main += `<div class="tvnow"><div class="vinyl ${ph==='loading'?'':'spin'}"><div class="lbl"><b>R</b></div></div><div><p class="mut">Suena una canción. ¿En qué año va?</p><div class="eq"><i></i><i></i><i></i><i></i></div></div></div>`;
    main += `<div class="tvline big"><h3>${avHTML(tp.name, v.players.indexOf(tp))}Línea de ${esc(tp.name)}</h3>${tlRowHTML(tp.tl, {tags, gaps:true})}</div>`;
  } else {
    main += `<div class="tvnow"><div class="vinyl ${ph==='loading'?'':'spin'}"><div class="lbl"><b>R</b></div></div><div><p class="mut">Cada uno ubica la canción en su propia línea</p><div class="eq"><i></i><i></i><i></i><i></i></div></div></div>`;
    v.players.filter(p=>p.plays).forEach(p => { main += `<div class="tvline">${'<h3>'+avHTML(p.name, v.players.indexOf(p))+esc(p.name)+(cur.placed.includes(p.pid)?' <span class="okt">ya la ubicó</span>':'')+'</h3>'}${tlRowHTML(p.tl)}</div>`; });
  }
  h += `<div class="tvgrid"><div class="tvmain">${main}</div><div class="tvside">${tvBoardHTML(v)}${v.isHost ? hostBarHTML(v) : ''}</div></div>`;
  return h;
}

function lobbyHTML(v){
  let h = `<div class="panel lobby"><div class="row" style="align-items:center"><div><p class="mut small">Código de la sala</p><div class="bigcode">${esc(v.code)}</div>${v.isHost ? `<button class="ghost" id="g-share" style="margin-top:10px">${ic('share')}Invitar</button>` : ''}</div>${v.isHost ? `<div class="qr" id="qr"></div>` : ''}</div></div>`;
  h += `<div class="panel"><h3>Jugadores</h3><div class="plist">${v.players.map(p => `<div class="pl ${p.online?'':'off'}">${avHTML(p.name, v.players.indexOf(p))}<span class="n">${esc(p.name)}${isMe(v,p.pid)?' (tú)':''}</span>${p.host ? `<span class="h">${p.plays ? 'Anfitrión' : 'Pone la música'}</span>` : ''}</div>`).join('')}</div></div>`;
  if(v.isHost) h += hostLobbyHTML(v);
  else h += `<div class="panel"><p>${v.set.mode === 'turnos' ? 'Por turnos, con desafíos' : 'Todos a la vez'}. Gana quien junte ${v.set.goal} cartas.</p><p class="mut small">Esperando que el anfitrión empiece la partida.</p></div>`;
  return h;
}
function hostLobbyHTML(v){
  const s = v.lobbySet, pls = getPls(), pool = songPool(s).length;
  const decs = [1950,1960,1970,1980,1990,2000,2010,2020];
  const seg = (key, opts) => `<div class="seg" data-set="${key}">${opts.map(([val,txt]) => `<button class="${String(s[key])===String(val)?'on':''}" data-v="${val}">${txt}</button>`).join('')}</div>`;
  let h = `<div class="panel"><h3>Modo</h3>${seg('mode', [['turnos','Por turnos'],['todos','Todos a la vez']])}
    <p class="mut small">${s.mode==='turnos' ? 'Cada uno en su turno, y los demás pueden desafiar con fichas.' : 'Todos ubican la misma canción a la vez. Nadie espera.'}</p>
    <div class="row"><label class="fld">Meta (cartas)<select data-num="goal">${[5,7,10,12,15].map(n=>`<option ${s.goal===n?'selected':''} value="${n}">${n}</option>`).join('')}</select></label>
    <label class="fld">Tiempo<select data-num="secs">${[20,30,45,60,90].map(n=>`<option ${s.secs===n?'selected':''} value="${n}">${n} s</option>`).join('')}</select></label>
    <label class="fld">Fichas<select data-num="tokens">${[0,1,2,3,4].map(n=>`<option ${s.tokens===n?'selected':''} value="${n}">${n}</option>`).join('')}</select></label></div>
    <div class="toggle"><span>¿Quién canta?<br><span class="mut small">Adivinar el artista da una ficha</span></span><button class="sw ${s.quiz?'on':''}" data-tog="quiz" aria-label="Quién canta"></button></div></div>`;
  h += `<div class="panel"><h3>Canciones</h3><div class="chips">${Object.keys(SRC_NAMES).map(k => `<button class="chip ${s.src[k]?'on':''}" data-src="${k}">${SRC_NAMES[k]} <b>${BANK.filter(x=>x.o===k).length}</b></button>`).join('')}
    ${pls.map(p => `<button class="chip ${s.pls.includes(p.id)?'on':''}" data-pl="${p.id}">${esc(p.name)} <b>${p.songs.length}</b></button>`).join('')}</div>
    <div class="row"><label class="fld">Desde<select data-num="from">${decs.map(d=>`<option ${s.from===d?'selected':''} value="${d}">${d===1950?'Los 50 o antes':'Los '+String(d).slice(2)}</option>`).join('')}</select></label>
    <label class="fld">Hasta<select data-num="to">${decs.map(d=>`<option ${s.to===d?'selected':''} value="${d}">${d>=2000?'Los '+d:'Los '+String(d).slice(2)}</option>`).join('')}</select></label></div>
    <p class="mut small">${pool} canciones en el mazo. ${pls.length ? '' : 'Puedes sumar tus playlists de Spotify en Mazos.'}</p></div>`;
  const spOk = !!SP.tok;
  h += `<div class="panel"><h3>Música</h3>${seg('audio', [['spotify','Spotify'],['clip','Clips de 30 s']])}`;
  if(s.audio === 'spotify'){
    h += spOk ? `<div class="row"><label class="fld">Dónde suena<select id="g-dev"><option value="">El que esté activo en Spotify</option>${(H.devs||[]).map(d=>`<option value="${esc(d.id)}" ${s.dev===d.id?'selected':''}>${esc(d.name)}</option>`).join('')}${s.dev && !(H.devs||[]).some(d=>d.id===s.dev) ? `<option value="${esc(s.dev)}" selected>${esc(s.devName||'Guardado')}</option>` : ''}</select></label><button class="ghost" id="g-devs" style="flex:0 0 auto;align-self:flex-end">${ic('redo')}Buscar</button></div>
      ${seg('startAt', [['inicio','Desde el inicio'],['coro','Desde la mitad']])}
      <p class="mut small">Abre Spotify en el equipo donde quieres que suene (celular, computador, Chromecast o parlante) antes de empezar.</p>`
      : `<p class="mut small">Para canciones completas, conecta tu cuenta Premium en Ajustes. Mientras, se usan clips.</p><button class="ghost" id="g-toset">${ic('gear')}Ir a Ajustes</button>`;
  } else h += `<p class="mut small">Fragmentos de 30 segundos que suenan en este equipo. No necesitan cuenta.</p>`;
  h += `</div>`;
  const n = v.players.filter(p=>p.online && p.plays).length;
  h += `<div class="sticky"><button class="main" id="g-start">${ic('play')}Empezar${n ? ` con ${n} jugador${n===1?'':'es'}` : ''}</button></div>`;
  return h;
}

function playHTML(v){
  const me = v.me || {}, cur = v.cur, mode = v.set.mode, ph = v.phase;
  const tp = cur && cur.turn ? v.players.find(p=>p.pid===cur.turn) : null;
  const mine = v.players.find(p=>isMe(v,p.pid));
  const myTurn = mode === 'turnos' ? (tp && isMe(v, tp.pid)) : me.plays;
  let title = '', sub = '';
  if(ph === 'loading'){ title = 'Buscando la canción…'; sub = mode==='turnos' && tp ? 'Turno de '+tp.name : 'Todos a la vez'; }
  else if(ph === 'place'){
    if(mode === 'turnos'){ title = myTurn ? 'Tu turno' : 'Turno de '+tp.name; sub = myTurn ? 'Ubica la canción en tu línea' : tp.name+' está ubicando la canción'; }
    else { const done = cur.placed.length, tot = v.players.filter(p=>p.plays && p.online).length; title = cur.mine != null ? 'Listo' : 'Ubica la canción'; sub = `${done} de ${tot} ya la ubicaron`; }
  }
  else if(ph === 'challenge'){ title = isMe(v, tp.pid) ? 'Los demás pueden desafiarte' : '¿Desafías a '+tp.name+'?'; sub = cur.turnSlot == null ? tp.name+' no alcanzó a ubicarla' : 'Si crees que se equivocó, elige otro lugar en su línea'; }
  else if(ph === 'reveal'){ title = 'Era de '+cur.song.y; sub = 'Así quedó la ronda'; }
  const mineNow = (ph === 'place' && myTurn && cur.mine == null) || (ph === 'challenge' && tp && !isMe(v,tp.pid) && me.plays && me.tokens > 0 && !cur.passed && !cur.chal.some(x=>isMe(v,x.pid)));
  let h = `<div class="status ${mineNow?'mine':''}">${ph==='reveal' ? '' : `<div class="vinyl ${ph==='loading'?'':'spin'}"><div class="lbl"><b>R</b></div></div>`}<div class="who"><h3>${esc(title)}</h3><p>${esc(sub)}</p></div>${['place','challenge'].includes(ph) ? cdHTML() : ph==='loading' ? '<div class="eq"><i></i><i></i><i></i><i></i></div>' : ''}</div>`;

  if(v.isHost && ph !== 'reveal') h += hostBarHTML(v);

  if(ph === 'loading'){ h += boardHTML(v); return h; }

  if(ph === 'reveal') return h + revealHTML(v);

  const quiz = cur.quiz && me.plays ? `<div class="panel sec"><h3>Bonus: ¿quién canta?</h3><p class="mut small" style="margin:-4px 0 10px">Si aciertas el artista ganas una ficha. No reemplaza ubicar la canción.</p><div class="quiz">${cur.quiz.opts.map((o,i)=>`<button data-quiz="${i}" class="${cur.quiz.my===i?'pick':''}" ${cur.quiz.my!=null?'disabled':''}>${esc(o)}</button>`).join('')}</div>${cur.quiz.my!=null?'<p class="mut small" style="margin-top:8px">Respuesta guardada. Se revela al final.</p>':''}</div>` : '';

  if(ph === 'place'){
    if(myTurn && cur.mine == null){
      h += `<div class="howto">${ic('here')}<span>${UI.sel==null ? 'Toca dónde va la canción en tu línea' : 'Bien. Ahora toca <b>Confirmar</b> (o elige otro lugar)'}</span></div>`;
      h += `<div class="sec">${tlHTML(mine.tl, {pick:true, sel:UI.sel})}</div>`;
      h += `<div class="sticky">${mode==='turnos' && me.tokens>0 && UI.sel==null ? `<button class="ghost" id="g-skip">${ic('skip')}Saltar canción</button>` : ''}<button class="main" id="g-place" ${UI.sel==null?'disabled':''}>${ic('check')}${UI.sel==null?'Elige un lugar':'Confirmar'}</button></div>`;
      h += quiz.replace('No reemplaza ubicar la canción.', 'Respóndelo antes de confirmar: no reemplaza ubicar la canción.');
    } else if(myTurn){
      h += `<div class="sec">${tlHTML(mine.tl, {tags:{[cur.mine]:{txt:'Tu elección', cls:'c'}}})}</div>${quiz}`;
    } else {
      h += quiz;
      if(tp) h += `<div class="sec"><h3>Línea de ${esc(tp.name)}</h3>${tlHTML(tp.tl)}</div>`;
      h += boardHTML(v);
    }
    return h;
  }
  if(ph === 'challenge'){
    const tags = {}; if(cur.turnSlot != null) tags[cur.turnSlot] = {txt:esc(tp.name)+' la puso aquí', cls:'c'};
    cur.chal.forEach(x => tags[x.slot] = {txt:ic('swords')+esc(pName(v,x.pid)), cls:'c'});
    const iChal = cur.chal.find(x=>isMe(v,x.pid));
    const can = me.plays && !isMe(v, tp.pid) && me.tokens > 0 && !iChal && !cur.passed;
    if(can && UI.sel != null && !tags[UI.sel]){ h += `<div class="sec">${tlHTML(tp.tl, {tags, pick:true, sel:UI.sel})}</div>`; }
    else h += `<div class="sec">${tlHTML(tp.tl, {tags, pick:can})}</div>`;
    if(can) h += `<div class="sticky"><button class="ghost" id="g-pass">Paso</button><button class="main" id="g-chal" ${UI.sel==null?'disabled':''}>${ic('swords')}${UI.sel==null?'Elige otro lugar':'Desafiar'}</button></div>`;
    else if(iChal) h += `<p class="mut">Desafío enviado. Si ${esc(tp.name)} falló y tú acertaste, la carta es tuya.</p>`;
    else if(me.plays && !isMe(v,tp.pid) && me.tokens < 1) h += `<p class="mut">No te quedan fichas para desafiar.</p>`;
    h += quiz;
    return h;
  }
  return h;
}
function hostBarHTML(v){
  const a = v.audio || {}, ph = v.phase;
  if(ph === 'loading' && a.err){
    const msg = a.err === 'gesture' ? 'Este equipo necesita un toque para dejar sonar la música.' :
      a.err === 'nodev' ? 'Spotify no encuentra dónde sonar. Abre Spotify en el equipo donde quieres que suene (celular, computador, Chromecast o parlante) y reintenta.' :
      a.err === 'premium' ? 'Spotify solo deja controlar la música con una cuenta Premium.' : 'No se pudo poner la canción ('+a.err+').';
    return `<div class="panel"><p>${esc(msg)}</p><div class="row"><button class="main" id="g-retry">${ic(a.err==='gesture'?'play':'redo')}${a.err==='gesture'?'Que suene':'Reintentar'}</button>${v.set.audio==='spotify'?`<button class="ghost" id="g-clips">Usar clips</button>`:''}</div></div>`;
  }
  if(ph === 'reveal'){
    const end = v.cur.winners && v.cur.winners.length;
    return `<div class="sticky" style="order:99"><button class="main" id="g-next">${ic(end?'check':'next')}${end?'Ver el resultado':'Siguiente canción'}</button></div>`;
  }
  if(['place','challenge'].includes(ph)) return `<div class="hostbar"><button id="g-pp">${ic(a.playing?'pause':'play')}${a.playing?'Pausa':'Seguir'}</button><button id="g-rs">${ic('redo')}Repetir</button>${ph==='place'?`<button id="g-swap">${ic('skip')}Otra</button>`:''}</div>`;
  return '';
}
function revealHTML(v){
  const cur = v.cur, s = cur.song, r = cur.res, mode = v.set.mode;
  const me = v.me || {}; let verdict = '';
  if(me.plays){ const tried = r.ok[me.pid] != null, got = r.got.includes(me.pid);
    verdict = got ? `<div class="verdict ok">${r.stolen ? '¡Robada!' : '¡Bien ahí!'}</div>` : tried ? `<div class="verdict bad">¡Nooo!</div>` : ''; }
  let h = verdict + `<div class="reveal"><div class="art" ${s.art?`style="background-image:url('${esc(s.art)}')"`:''}>${s.art?'':ic('music')}</div><div><div class="y" data-odo="${s.y}">${s.y}</div><div class="t">${esc(s.t)}</div><div class="a">${esc(s.a)}</div></div></div>`;
  const lines = [];
  if(mode === 'turnos'){
    const tp = v.players.find(p=>p.pid===cur.turn);
    if(r.got.includes(tp.pid)) lines.push(['ok', `${tp.name} acertó y se queda con la carta`]);
    else lines.push(['bad', cur.turnSlot == null ? `${tp.name} no alcanzó a ubicarla` : `${tp.name} se equivocó`]);
    cur.chal.forEach(x => lines.push([r.ok[x.pid]?'ok':'bad', r.ok[x.pid] ? `${pName(v,x.pid)} desafió bien y ${r.stolen && r.got.includes(x.pid) ? 'se roba la carta' : 'acertó'}` : `${pName(v,x.pid)} desafió y perdió su ficha`]));
  } else {
    v.players.filter(p=>p.plays).forEach(p => { const ok = r.ok[p.pid]; lines.push([ok?'ok':'bad', ok==null ? `${p.name} no la ubicó` : ok ? `${p.name} acertó` : `${p.name} se equivocó`]); });
  }
  if(cur.quiz){ const who = r.quizOk.map(pid=>pName(v,pid)); lines.push([who.length?'ok':'bad', who.length ? `Adivinaron el artista y ganan una ficha: ${who.join(', ')}` : `Nadie adivinó el artista (era ${cur.answer})`]); }
  h += `<div class="res">${lines.map(([c,t])=>`<div class="${c}">${ic(c==='ok'?'check':'close')}<span>${esc(t)}</span></div>`).join('')}</div>`;
  if(cur.winners && cur.winners.length) h += `<div class="panel"><h3>${esc(cur.winners.map(pid=>pName(v,pid)).join(' y '))} llegó a la meta</h3></div>`;
  // línea relevante: la mía si gané la carta o la jugué; si no, la del jugador del turno
  const mine = v.players.find(p=>isMe(v,p.pid));
  let showP = mode === 'turnos' ? v.players.find(p=>p.pid===cur.turn) : mine;
  if(mine && r.got.includes(mine.pid)) showP = mine;
  if(showP){
    const got = r.got.includes(showP.pid), tags = {};
    if(!got){ const prev = r.prevTl[showP.pid] || showP.tl; const by = mode==='turnos' ? cur.turnSlot : r.by[showP.pid];
      if(by != null) tags[by] = {txt:'Aquí la pusiste'.replace('pusiste', isMe(v,showP.pid)?'pusiste':'puso'), cls:'bad'};
      let i = 0; while(i < prev.length && prev[i].y <= s.y) i++; if(tags[i]) tags[i] = {txt:'Correcto: '+s.y, cls:'good'}; else tags[i] = {txt:'Iba aquí: '+s.y, cls:'good'};
      h += `<div class="sec"><h3>${isMe(v,showP.pid)?'Tu línea':'Línea de '+esc(showP.name)}</h3>${tlHTML(prev, {tags})}</div>`;
    } else h += `<div class="sec"><h3>${isMe(v,showP.pid)?'Tu línea':'Línea de '+esc(showP.name)}</h3>${tlHTML(showP.tl, {newId:s.id})}</div>`;
  }
  h += boardHTML(v);
  if(v.isHost) h += hostBarHTML(v);
  else h += `<p class="mut small" style="text-align:center">El anfitrión pasa a la siguiente canción.</p>`;
  return h;
}
function boardHTML(v){
  const goal = v.set.goal, turn = v.cur && v.cur.turn;
  return `<div class="sec"><h3>Marcador</h3><div class="board">${v.players.filter(p=>p.plays).sort((a,b)=>b.tl.length-a.tl.length).map(p => `<div class="bp ${p.pid===turn?'turn':''} ${p.online?'':'off'}">${avHTML(p.name, v.players.indexOf(p))}<div style="flex:1;min-width:0"><div class="row" style="gap:8px"><span class="n">${esc(p.name)}${isMe(v,p.pid)?' (tú)':''}</span>${tokShort(p.tokens)}<span class="c" style="flex:0 0 auto">${p.tl.length}/${goal}</span></div><div class="bar"><i style="width:${Math.min(100,p.tl.length/goal*100)}%"></i></div></div></div>`).join('')}</div></div>`;
}
function endHTML(v){
  const r = v.rank || [], w = r[0];
  let h = `<div class="panel podium"><svg class="i crown" viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg><p class="mut">Gana</p><div class="w">${esc(w ? w.name : '—')}</div><p class="mut">${w ? `${w.n} cartas en la línea` : ''}</p></div>`;
  h += `<div class="board">${r.map((p,i)=>`<div class="bp"><span class="c" style="width:24px">${i+1}</span>${avHTML(p.name, v.players.findIndex(x=>x.pid===p.pid))}<span class="n">${esc(p.name)}</span>${tokShort(p.tokens)}<span class="c">${p.n}</span></div>`).join('')}</div>`;
  const mine = v.players.find(p=>isMe(v,p.pid));
  if(mine && mine.tl.length) h += `<div class="sec"><h3>Tu línea de tiempo</h3>${tlHTML(mine.tl)}</div>`;
  if(v.isHost) h += `<div class="sticky"><button class="main" id="g-again">${ic('redo')}Otra partida con la misma sala</button></div>`;
  else h += `<p class="mut small" style="text-align:center">El anfitrión puede empezar otra partida.</p>`;
  return h;
}
function bindGame(v){
  const on = (id, f) => { const e = $(id); if(e) e.onclick = f; };
  on('#g-exit', () => { if(H){ if(confirmExit()) hostClose(); } else leaveC(); });
  document.querySelectorAll('[data-slot]').forEach(e => e.onclick = () => { UI.sel = +e.dataset.slot; if(v.phase === 'place') send({t:'sel', slot:UI.sel}); render(v); vibrate(15); SFX.init(); SFX.tick(); });
  on('#g-place', () => { if(UI.sel == null) return; send({t:'place', slot:UI.sel}); });
  on('#g-chal', () => { if(UI.sel == null) return; send({t:'chal', slot:UI.sel}); UI.sel = null; });
  on('#g-pass', () => send({t:'pass'}));
  on('#g-skip', () => send({t:'skip'}));
  document.querySelectorAll('[data-quiz]').forEach(e => e.onclick = () => send({t:'quiz', i:+e.dataset.quiz}));
  if(!H) return;
  on('#g-start', () => { SFX.init(); AU.unlock(); hAct(HOST, {t:'start'}); });
  on('#g-next', () => hAct(HOST, {t:'next'}));
  on('#g-again', () => hAct(HOST, {t:'lobby'}));
  on('#g-retry', () => hAct(HOST, {t:'retry'}));
  on('#g-clips', () => hAct(HOST, {t:'clips'}));
  on('#g-swap', () => hAct(HOST, {t:'swap'}));
  on('#g-pp', async () => { try{ await AU.toggle(); }catch(e){ toast(e.message); } push(); });
  on('#g-rs', async () => { try{ await AU.restart(); }catch(e){ toast(e.message); } push(); });
  on('#g-toset', () => { openSettings(); });
  on('#g-share', () => { const url = location.origin + location.pathname + '?sala=' + H.code;
    if(navigator.share) navigator.share({title:'Rebobina', text:'Únete a mi sala de Rebobina con el código '+H.code, url}).catch(()=>{});
    else { navigator.clipboard && navigator.clipboard.writeText(url); toast('Enlace copiado'); } });
  on('#g-devs', loadDevices);
  const dev = $('#g-dev'); if(dev) dev.onchange = () => { H.set.dev = dev.value || null; H.set.devName = dev.selectedOptions[0].textContent; LS.set('set', H.set); };
  document.querySelectorAll('[data-set] button').forEach(b => b.onclick = () => { H.set[b.parentNode.dataset.set] = b.dataset.v; if(H.set.audio==='spotify' && !H.devs && SP.tok) loadDevices(); LS.set('set', H.set); push(); });
  document.querySelectorAll('[data-num]').forEach(s => s.onchange = () => { H.set[s.dataset.num] = +s.value; if(H.set.from > H.set.to){ if(s.dataset.num==='from') H.set.to = H.set.from; else H.set.from = H.set.to; } LS.set('set', H.set); push(); });
  document.querySelectorAll('[data-tog]').forEach(b => b.onclick = () => { H.set[b.dataset.tog] = !H.set[b.dataset.tog]; LS.set('set', H.set); push(); });
  document.querySelectorAll('[data-src]').forEach(b => b.onclick = () => { H.set.src[b.dataset.src] = !H.set.src[b.dataset.src]; LS.set('set', H.set); push(); });
  document.querySelectorAll('[data-pl]').forEach(b => b.onclick = () => { const id = b.dataset.pl, a = H.set.pls; H.set.pls = a.includes(id) ? a.filter(x=>x!==id) : a.concat(id); LS.set('set', H.set); push(); });
  const qr = $('#qr'); if(qr && window.QRCode && !qr.childElementCount){ try{ new QRCode(qr, {text:location.origin+location.pathname+'?sala='+H.code, width:132, height:132, correctLevel:QRCode.CorrectLevel.M}); }catch(e){} }
}
function confirmExit(){ return H.phase === 'lobby' || window.confirm('¿Cerrar la sala? La partida termina para todos.'); }
async function loadDevices(){
  try{ H.devs = await SP.devices(); if(!H.devs.length) toast('Spotify no ve dispositivos. Abre la app de Spotify y vuelve a buscar.', 4000); }
  catch(e){ toast(e.message, 4000); H.devs = []; }
  push();
}
function confetti(n){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelector('.confetti')) return;
  const c = document.createElement('canvas'); c.className = 'confetti'; document.body.appendChild(c);
  const W = c.width = innerWidth, Hh = c.height = innerHeight, x = c.getContext('2d');
  const cols = ['#ffd23f','#ff3d7f','#3ee6b5','#5ab4ff','#ff7a2f','#b18cff','#fff4e0'];
  const ps = Array.from({length:n||140}, () => ({x:Math.random()*W, y:-20-Math.random()*Hh*.5, vx:(Math.random()-.5)*3, vy:2+Math.random()*3, r:Math.random()*6.3, w:6+Math.random()*6, c:cols[Math.random()*cols.length|0]}));
  let f = 0; (function step(){ x.clearRect(0,0,W,Hh); ps.forEach(p=>{ p.x+=p.vx; p.y+=p.vy; p.r+=.1; x.save(); x.translate(p.x,p.y); x.rotate(p.r); x.fillStyle=p.c; x.fillRect(-p.w/2,-3,p.w,6); x.restore(); });
    if(++f < 200) requestAnimationFrame(step); else c.remove(); })();
}

/* ====================== MAZOS (playlists propias) ====================== */
function renderDecks(){
  const pls = getPls(), spOk = !!SP.tok;
  let h = `<div class="panel"><h3>Banco de Rebobina</h3><p class="mut small">${BANK.length} canciones con su año original: ${BANK.filter(s=>s.o==='c').length} chilenas, ${BANK.filter(s=>s.o==='l').length} latinas y ${BANK.filter(s=>s.o==='i').length} internacionales. Se eligen al crear la sala.</p></div>`;
  h += `<div class="panel"><h3>Tus mazos</h3>${pls.length ? `<div class="list">${pls.map(p=>`<div class="li"><div class="n"><b>${esc(p.name)}</b><span class="mut small">${p.songs.length} canciones${p.pending?', revisando años…':''}</span></div><button class="ghost" data-open="${p.id}">Ver</button></div>`).join('')}</div>` : '<p class="mut small">Todavía no tienes mazos propios.</p>'}</div>`;
  h += `<div class="panel"><h3>Importar una playlist de Spotify</h3>`;
  if(spOk) h += `<p class="mut small">Spotify solo entrega el contenido de playlists tuyas o en las que colaboras. Para usar una playlist ajena, primero cópiala a una tuya en la app de Spotify.</p><button id="dk-load">${ic('music')}Elegir de mis playlists</button><div id="dk-list" class="list"></div>`;
  else h += `<p class="mut small">Conecta tu cuenta de Spotify en Ajustes para importar tus playlists.</p><button class="ghost" id="dk-set">${ic('gear')}Ir a Ajustes</button>`;
  h += `</div>`;
  h += `<div class="panel"><h3>Escribir un mazo a mano</h3><p class="mut small">Una canción por línea, con el año: <b>1986 - Soda Stereo - Persiana americana</b></p>
    <input class="txt" id="dk-tname" placeholder="Nombre del mazo" maxlength="30"><textarea class="txt" id="dk-text" rows="6" style="font-size:15px;text-align:left;resize:vertical" placeholder="1990 - Los Prisioneros - Tren al sur"></textarea><button id="dk-save">${ic('plus')}Guardar mazo</button></div>`;
  $('#decks').innerHTML = h;
  document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openDeck(b.dataset.open));
  const on = (id,f)=>{ const e=$(id); if(e) e.onclick=f; };
  on('#dk-set', openSettings);
  on('#dk-load', async () => {
    const el = $('#dk-list'); el.innerHTML = '<p class="mut small">Cargando…</p>';
    try{ const j = await SP.api('/me/playlists?limit=50'); const items = (j.items||[]).filter(Boolean);
      el.innerHTML = items.map(p=>`<div class="li"><div class="n"><b>${esc(p.name)}</b><span class="mut small">${(p.items||p.tracks||{}).total ?? ''} canciones</span></div><button data-imp="${esc(p.id)}" data-name="${esc(p.name)}">Importar</button></div>`).join('') || '<p class="mut small">No encontré playlists en tu cuenta.</p>';
      document.querySelectorAll('[data-imp]').forEach(b => b.onclick = () => importSpotify(b.dataset.imp, b.dataset.name));
    }catch(e){ el.innerHTML = `<p class="mut small">${esc(e.message)}</p>`; }
  });
  on('#dk-save', () => {
    const name = $('#dk-tname').value.trim() || 'Mi mazo', songs = [];
    $('#dk-text').value.split('\n').forEach(l => { l = l.trim(); if(!l) return; const m = l.match(/\b(19[0-9]{2}|20[0-9]{2})\b/); if(!m) return;
      const rest = l.replace(m[0],'').replace(/[\(\)\[\]]/g,' ').split(/\s+[-–—]\s+|\s*\|\s*/).map(x=>x.trim()).filter(Boolean);
      if(rest.length < 2) return; songs.push({id:'t'+hash(norm(rest[0])+'|'+norm(rest[1])), y:+m[0], a:rest[0], t:rest.slice(1).join(' - '), o:'p'}); });
    if(!songs.length){ toast('No encontré canciones con el formato "año - artista - canción"'); return; }
    const pls = getPls(); pls.push({id:'p'+Date.now().toString(36), name, kind:'txt', songs}); savePls(pls);
    toast(`Mazo guardado con ${songs.length} canciones`); renderDecks();
  });
}
/* año original: Spotify suele mostrar el año del remaster; MusicBrainz guarda la primera publicación */
async function mbYear(s){
  const get = async q => { const r = await fetch('https://musicbrainz.org/ws/2/recording?fmt=json&limit=10&query='+encodeURIComponent(q)); if(r.status === 503){ await sleep(2000); return null; } const j = await r.json(); return j.recordings||[]; };
  const yrs = recs => recs.map(r=>parseInt((r['first-release-date']||'').slice(0,4))).filter(y=>y>1900);
  try{
    if(s.isrc){ const rs = await get('isrc:'+s.isrc); if(rs && rs.length){ const y = yrs(rs); if(y.length) return Math.min(...y); } await sleep(1100); }
    const A = norm(firstArtist(s.a)), T = norm(stripTitle(s.t));
    const rs = await get(`recording:"${stripTitle(s.t)}" AND artist:"${firstArtist(s.a)}"`);
    if(!rs) return null;
    const ok = rs.filter(r => r.score >= 90 && norm(r.title) === T && (r['artist-credit']||[]).some(c => norm(c.name||(c.artist&&c.artist.name)).includes(A)));
    const y = yrs(ok); return y.length ? Math.min(...y) : null;
  }catch(e){ return null; }
}
let importing = false;
async function importSpotify(id, name){
  if(importing){ toast('Ya hay una importación en curso'); return; }
  importing = true;
  const el = $('#dk-list'); el.innerHTML = `<p id="imp-msg">Leyendo la playlist…</p><div class="prog"><i id="imp-bar" style="width:0"></i></div>`;
  const msg = t => { const m = $('#imp-msg'); if(m) m.textContent = t; }, bar = p => { const b = $('#imp-bar'); if(b) b.style.width = (p*100)+'%'; };
  try{
    const songs = []; let off = 0, total = 1;
    while(off < total){
      const j = await SP.api(`/playlists/${id}/items?limit=50&offset=${off}`);
      total = j.total || 0; off += 50;
      (j.items||[]).forEach(it => { const tr = it.item || it.track; if(!tr || tr.type !== 'track' || tr.is_local || !tr.album) return;
        const y = parseInt((tr.album.release_date||'').slice(0,4));
        songs.push({id:'s'+tr.id, t:stripTitle(tr.name)||tr.name, a:tr.artists.map(a=>a.name).join(' & '), y:y||null, ySp:y||null, uri:tr.uri, isrc:tr.external_ids && tr.external_ids.isrc, art:(tr.album.images[1]||tr.album.images[0]||{}).url, o:'p'}); });
      msg(`Leí ${songs.length} de ${total} canciones`);
    }
    if(!songs.length){ throw new Error('La playlist no tiene canciones que pueda leer. Si no es tuya, cópiala primero a una playlist propia.'); }
    const pls = getPls(), pid = 'p'+Date.now().toString(36);
    pls.push({id:pid, name, kind:'sp', songs, pending:true}); savePls(pls);
    for(let i=0;i<songs.length;i++){
      msg(`Revisando el año original: ${i+1} de ${songs.length}`); bar((i+1)/songs.length);
      const y = await mbYear(songs[i]);
      if(y && (!songs[i].y || y < songs[i].y)) songs[i].y = y;
      songs[i].chk = true;
      if(i % 5 === 4 || i === songs.length-1){ const all = getPls(), p = all.find(x=>x.id===pid); if(!p) break; p.songs = songs; p.pending = i < songs.length-1; savePls(all); }
      await sleep(1100);
    }
    toast(`Listo: ${songs.length} canciones importadas`); openDeck(pid);
  }catch(e){ msg(e.message); }
  importing = false;
}
let deckOpen = null;
function openDeck(id){
  const p = getPls().find(x=>x.id===id); if(!p) return; deckOpen = id;
  $('#dk-title').textContent = p.name;
  const fixed = p.songs.filter(s=>s.ySp && s.y < s.ySp).length;
  let h = `<div class="panel"><p>${p.songs.length} canciones.${p.kind==='sp' ? ` Corregí el año de ${fixed} que Spotify mostraba con el año del remaster o de la recopilación.` : ''}</p><p class="mut small">Revisa los años marcados y corrige los que no te cuadren. Se guardan solos.</p></div>`;
  h += `<div class="panel">${p.songs.map((s,i)=>`<div class="edit-row"><input class="txt" inputmode="numeric" maxlength="4" data-y="${i}" value="${s.y||''}"><div class="tx"><b>${esc(s.t)}</b><span class="mut">${esc(s.a)}</span>${s.ySp && s.y < s.ySp ? `<div class="warn">Spotify decía ${s.ySp}</div>` : ''}${s.y ? '' : '<div class="warn">Falta el año: no entra al juego</div>'}</div></div>`).join('')}</div>`;
  h += `<button class="ghost" id="dk-del">${ic('trash')}Borrar este mazo</button>`;
  $('#deck').innerHTML = h; show('deck');
  document.querySelectorAll('[data-y]').forEach(inp => inp.onchange = () => { const all = getPls(), q = all.find(x=>x.id===id), y = parseInt(inp.value); if(q && y > 1900 && y < 2100){ q.songs[+inp.dataset.y].y = y; savePls(all); toast('Año guardado'); } });
  $('#dk-del').onclick = () => { if(!confirm('¿Borrar el mazo "'+p.name+'"?')) return; savePls(getPls().filter(x=>x.id!==id)); renderDecks(); show('decks'); };
}

/* ====================== AJUSTES ====================== */
function openSettings(){
  const tok = SP.tok, me = LS.get('spme','');
  let h = `<div class="panel"><h3>Spotify</h3>`;
  if(tok) h += `<p>Conectado${me ? ' como <b>'+esc(me)+'</b>' : ''}.</p><p class="mut small">La música suena en la app de Spotify o en un parlante conectado a Spotify. Necesita cuenta Premium.</p><button class="ghost" id="st-out">Desconectar</button>`;
  else h += `<p class="mut small">Para canciones completas, el anfitrión conecta su cuenta Premium. Spotify exige registrar una app propia (gratis):</p>
    <ol class="small" style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
      <li>Entra a developer.spotify.com con tu cuenta y crea una app (Web API).</li>
      <li>En Redirect URIs pega esta dirección exacta:<code class="cp">${esc(SP.redirect())}</code></li>
      <li>En User Management agrega el correo de cada cuenta que vaya a ser anfitrión (hasta 5).</li>
      <li>Copia el Client ID y pégalo aquí.</li></ol>
    <input class="txt" id="st-cid" placeholder="Client ID" value="${esc(SP.cid)}" autocomplete="off" spellcheck="false" style="font-size:15px">
    <button class="main" id="st-in">${ic('music')}Conectar Spotify</button>`;
  h += `</div>`;
  h += `<div class="panel"><h3>Historial</h3><p class="mut small">Las canciones que ya sonaron quedan al final del mazo, para que no se repitan. Llevas ${Object.keys(seen).length} escuchadas.</p><button class="ghost" id="st-clear">Borrar historial</button></div>`;
  h += `<div class="panel"><p class="mut small">Rebobina versión ${VERSION}. Banco de ${BANK.length} canciones.</p></div>`;
  $('#settings').innerHTML = h; show('settings');
  const on = (id,f)=>{ const e=$(id); if(e) e.onclick=f; };
  on('#st-in', () => { LS.set('spcid', $('#st-cid').value.trim()); SP.login(); });
  on('#st-out', () => { SP.logout(); openSettings(); });
  on('#st-clear', () => { if(confirm('¿Borrar el historial de canciones escuchadas?')){ seen = {}; LS.set('seen', seen); toast('Historial borrado'); openSettings(); } });
}

/* ====================== arranque ====================== */
(function init(){
  $('#b-create').innerHTML = ic('plus')+'Crear sala';
  $('#b-join').innerHTML = ic('join')+'Unirme a una sala';
  $('#b-decks').innerHTML = ic('decks')+'Mazos';
  $('#b-settings').innerHTML = ic('gear')+'Ajustes';
  $('#b-help').innerHTML = ic('help')+'Ayuda';
  $('#ver').textContent = 'Versión '+VERSION+'. '+BANK.length+' canciones';
  $('#l-ver').textContent = 'Versión '+VERSION;
  $('#l-count').textContent = `${BANK.length} canciones chilenas, latinas e internacionales, y tus propias playlists de Spotify.`;
  $('#l-play').innerHTML = ic('play')+'Jugar ahora'; $('#l-play2').innerHTML = ic('play')+'Entrar a la app';
  $('#l-play').onclick = $('#l-play2').onclick = () => { SFX.init(); SFX.coin(); show('home'); };
  $('#l-how').onclick = () => $('#l-steps').scrollIntoView({behavior:'smooth'});
  buildLanding();
  document.querySelectorAll('[data-back]').forEach(b => { b.innerHTML = ic('back'); b.onclick = () => show('home'); });
  $('#dk-back').innerHTML = ic('back'); $('#dk-back').onclick = () => { renderDecks(); show('decks'); };
  const nm = LS.get('name',''); $('#c-name').value = nm; $('#j-name').value = nm;
  $('#b-create').onclick = () => show('create');
  $('#b-join').onclick = () => show('join');
  $('#b-decks').onclick = () => { renderDecks(); show('decks'); };
  $('#b-settings').onclick = openSettings;
  $('#b-help').onclick = () => show('help');
  document.querySelectorAll('.sw[id]').forEach(b => b.addEventListener('click', () => b.classList.toggle('on')));
  $('#c-go').onclick = hostCreate;
  $('#j-go').onclick = () => clientJoin($('#j-code').value, ($('#j-name').value||'').trim() || 'Jugador', $('#j-tv').classList.contains('on'));
  const q = new URLSearchParams(location.search);
  if(q.get('sala')){ $('#j-code').value = q.get('sala').toUpperCase().slice(0,4); show('join'); }
  else if(q.get('code') || q.get('error')) show('home');
  else if(IS_STANDALONE || q.get('app')){ const sp = $('#splash'); sp.classList.add('on'); show('home');
    setTimeout(()=>{ sp.classList.add('out'); setTimeout(()=>sp.classList.remove('on','out'), 460); }, 1300); }
  else show('landing');
  SP.handleRedirect().then(was => { if(was) openSettings(); });
  if('serviceWorker' in navigator && !TEST_BC && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(()=>{});
})();

/* ====================== landing ====================== */
function buildLanding(){
  const w = $('#l-word'); w.innerHTML = [...'Rebobina'].map((c,i)=>`<span class="ch" style="animation-delay:${.35+i*.07}s">${c}</span>`).join('');
  const pick = shuffle(BANK).slice(0, 24).map((s,i) => cardHTML(s, '', `--r:${(i%2?1:-1)*(1+Math.random()*2).toFixed(1)}deg`));
  const half = n => pick.slice(n, n+12).join('');
  $('#mq1').innerHTML = half(0) + half(0); $('#mq2').innerHTML = half(12) + half(12);
  const hero = document.querySelector('.hero');
  [1958,1969,1977,1985,1991,2004,2013,2024].forEach((y,i) => { const f = document.createElement('span'); f.className = 'floaty'; f.textContent = y;
    f.style.cssText = `left:${6+((i*37)%86)}%;top:${10+((i*53)%70)}%;--r:${(i%2?1:-1)*8}deg;animation-delay:${i*.9}s;color:${['#ffd23f','#ff3d7f','#3ee6b5','#5ab4ff'][i%4]}`; hero.appendChild(f); });
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if(e.isIntersecting){ e.target.classList.add('seen'); io.unobserve(e.target); } }), {threshold:.05}) : null;
  document.querySelectorAll('.reveal-on-scroll').forEach(e => io ? io.observe(e) : e.classList.add('seen'));
}
function dealHome(){
  const el = $('#mini-tl'); if(!el) return;
  const a = shuffle(BANK.filter(s=>s.y < 1990)).slice(0,1)[0], b = shuffle(BANK.filter(s=>s.y > 2000)).slice(0,1)[0];
  el.innerHTML = cardHTML(a, '', '--r:-1.6deg;--d:.1s') + MYSTERY.replace('Ubícala aquí','¿Antes o después?').replace('class="card mystery"', 'class="card mystery" style="--r:1.2deg;--d:.25s"') + cardHTML(b, '', '--r:-.8deg;--d:.4s');
}
