/* Rebobina — juego musical de líneas de tiempo
   Un equipo (celular, computador o TV) crea la sala (anfitrión): lleva la partida y hace sonar la música.
   Los demás se conectan directo a él por WebRTC (PeerJS). Con ?bc=1 se usa BroadcastChannel (pruebas). */
'use strict';
const VERSION = '2.3.2';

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
  skip:'<path d="M6 5.5v13l9-6.5z"/><path d="M18 5v14"/>', clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', card:'<rect x="6" y="3.5" width="12" height="17" rx="2" transform="rotate(-12 12 12)"/><path d="M9 8.5h4" transform="rotate(-12 12 12)"/>', next:'<path d="M5 12h13M13 6l6 6-6 6"/>', check:'<path d="M5 12.5l4.5 4.5L19 7"/>',
  join:'<path d="M14 4h5v16h-5"/><path d="M4 12h11M11 8l4 4-4 4"/>', decks:'<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M7 4h10"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6M12 17h.01"/>',
  share:'<path d="M12 4v11M8 8l4-4 4 4"/><path d="M5 13v6h14v-6"/>', music:'<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  here:'<path d="M12 5v14M7 14l5 5 5-5"/>', speaker:'<rect x="6" y="3" width="12" height="18" rx="2"/><circle cx="12" cy="14" r="3.2"/><path d="M12 7h.01"/>',
  trash:'<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>', swords:'<path d="M5 5l9 9M19 5l-9 9M4 16l4 4M20 16l-4 4"/>'
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${IC[n]||''}</svg>`;
const decCol = y => `var(--d${y<1960?50:y<1970?60:y<1980?70:y<1990?80:y<2000?90:y<2010?'00':y<2020?10:20})`;
function show(id){ document.querySelectorAll('.screen').forEach(s=>s.classList.toggle('on', s.id==='s-'+id)); window.scrollTo(0,0); if(id==='home') dealHome(); }
const AVC = ['#b8402a','#b08a36','#3d7a6a','#2f5d7c','#7a3e6b','#8a5a2b','#5f7a34','#9a4d5e'];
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
    this.fell = null;
    if(set.audio === 'spotify'){
      try{
        const r = await SP.find(song); if(!r) throw Object.assign(new Error('nf'), {nf:true});
        this.art = r.art || this.art;
        const pos = set.startAt === 'coro' ? 40000 + Math.random()*15000 : 0;
        try{ await SP.play(r.uri, set.dev, pos); }
        catch(e){
          if(e.status !== 404) throw e;
          // el equipo se durmió o cambió: buscar otro equipo con Spotify abierto
          const ds = await SP.devices().catch(() => []);
          const d = ds.find(x => x.id === set.dev) || ds.find(x => set.devName && x.name === set.devName) || ds.find(x => x.is_active) || ds[0];
          if(!d) throw e;
          set.dev = d.id; set.devName = d.name; await SP.play(r.uri, d.id, pos);
        }
        this.kind = 'spotify'; this.playing = true; this.startAt = pos; return true;
      }catch(e){
        if(e.status === 403) throw e;              // sin Premium: hay que avisar
        // cualquier otra falla: esta canción va en clip y la próxima vuelve a intentar con Spotify
        this.fell = e.nf ? 'nf' : e.status === 401 ? 'sesion' : e.status === 404 ? 'nodev' : 'err';
      }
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
  async pause(){ if(this.kind === 'spotify'){ if(this.playing){ await SP.pause(); this.playing = false; } } else if(this.kind === 'clip'){ this.el.pause(); this.playing = false; } },
  async resume(){ if(this.playing || !this.kind) return; if(this.kind === 'spotify'){ await SP.resume(); } else { await this.el.play(); } this.playing = true; },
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
const DEF_SET = {mode:'turnos', goal:10, secs:45, tokens:2, quiz:true, year:false, bet:false, hint:false, trade:false, intro:false, flash:0, songs:15, audio:'clip', startAt:'inicio', src:{c:true,l:true,i:true}, pls:[], from:1950, to:2020, dev:null, devName:''};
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
function newPlayer(pid, name, conn){ return {pid, name, conn, online:true, spec:false, tv:false, tl:[], tokens:0, lvl:'orig'}; }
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
const LVL = {orig:'Original', pro:'Pro', exp:'Expert'};
const LVL_NEXT = {orig:'pro', pro:'exp', exp:'orig'};
const TOK_CAP = 5;
const THEMES = {c:'Ronda chilena', l:'Ronda latina', i:'Ronda internacional', d1950:'Solo los 50', d1960:'Solo los 60', d1970:'Solo los 70', d1980:'Solo los 80', d1990:'Solo los 90', d2000:'Solo los 2000', d2010:'Solo los 2010', d2020:'Solo los 2020'};
const themeOk = (th, s) => th[0] === 'd' ? Math.floor(s.y/10)*10 === +th.slice(1) : s.o === th;
const isCoop = () => H.set.mode === 'coop';
const isPts = () => H.set.mode === 'puntos';
const PTS = {place:2, a:1, t:1, y:2, near:1, card:1};
const tlOf = p => isCoop() ? H.coop.tl : p.tl;
function hStart(){
  const ps = H.players.filter(p => p.online && !p.tv && (p.pid !== HOST || H.hostPlays));
  if(!ps.length){ toast('Todavía no hay jugadores'); return; }
  H.players.forEach(p => { p.spec = !ps.includes(p); p.tl = []; p.pts = 0; p.cards = 0; p.lvl = isPts() ? 'orig' : (p.lvl || 'orig');
    p.tokens = p.lvl === 'pro' ? 5 : p.lvl === 'exp' ? 3 : H.set.tokens; });
  H.deck = buildDeck(); H.nextSong = null; H.nextTheme = null;
  const need = isPts() ? H.set.songs + ps.length + 2 : (isCoop() ? 1 : ps.length) * (H.set.goal + 4);
  if(H.deck.length < ps.length + 5){ toast('El mazo tiene muy pocas canciones para estos filtros'); return; }
  if(H.deck.length < need) toast(`Ojo: el mazo tiene ${H.deck.length} canciones; puede acabarse antes de la meta`, 4000);
  if(isCoop()){ H.coop = {tl:[H.deck.shift()], lives:H.set.tokens || 3}; hMarkSeen([H.coop.tl[0].id]); }
  else { H.coop = null; ps.forEach(p => { p.tl = [H.deck.shift()]; }); hMarkSeen(ps.map(p=>p.tl[0].id)); }
  H.order = shuffle(ps.map(p=>p.pid)); H.ti = 0; H.round = 0;
  LS.set('set', H.set); AU.unlock(); SFX.init();
  hNextSong(false);
}
function hMarkSeen(ids){ const t = Date.now(); markSeen(ids, t); H.players.forEach(p => { if(p.conn && p.online) p.conn.send({t:'seen', ids, at:t}); }); }
function curTurn(){ // siguiente jugador conectado
  for(let i=0;i<H.order.length;i++){ const pid = H.order[(H.ti+i) % H.order.length], p = H.players.find(x=>x.pid===pid); if(p && p.online && plays(p)){ H.ti = (H.ti+i) % H.order.length; return pid; } }
  return H.order[H.ti % H.order.length];
}
function drawFor(theme){
  if(!theme) return draw();
  if(H.nextSong){ H.deck.unshift(H.nextSong); H.nextSong = null; }
  const i = H.deck.findIndex(s => themeOk(theme, s));
  if(i < 0){ toast('No quedan canciones para esa ronda temática'); return draw(); }
  return H.deck.splice(i, 1)[0];
}
async function hNextSong(sameTurn, tries){
  clearTimers(); tries = tries||0;
  const theme = (!sameTurn || !H.cur) ? H.nextTheme : (H.cur && H.cur.themeKey);
  const song = drawFor(theme);
  if(!song){ toast('Se acabó el mazo'); return hEnd(); }
  H.k++;
  if(!sameTurn && isPts() && H.round >= H.set.songs){ H.deck.unshift(song); return hEnd(); }
  if(!sameTurn) H.round++;
  const mode = H.set.mode;
  const flash = !sameTurn ? (mode === 'turnos' && H.set.flash > 0 && H.round % H.set.flash === 0) : !!(H.cur && H.cur.flash);
  const turn = (mode === 'turnos' && !flash) || mode === 'coop' ? (sameTurn && H.cur && H.cur.turn ? H.cur.turn : curTurn()) : null;
  if(!sameTurn) H.nextTheme = null;
  H.cur = {k:H.k, song, turn, flash, themeKey:theme||null, theme:theme ? THEMES[theme] : null,
    by:{}, tent:{}, at:{}, ans:{}, bet:{}, hint:{}, trade:{}, introBy:{}, introOpen:false, chal:[], passed:{}, opts:optsFor(song)};
  H.phase = 'loading'; H.audioErr = null; push();
  const k = H.k;
  try{
    const once = H.clipOnce; H.clipOnce = false;
    await AU.play(song, once ? Object.assign({}, H.set, {audio:'clip'}) : H.set);
    if(!H || H.k !== k) return;
    if(AU.fell && AU.fell !== 'nf'){ const msg = {sesion:'La sesión de Spotify venció: reconecta en Ajustes. Mientras, clips de 30 s.', nodev:'Spotify no encuentra dónde sonar: abre la app de Spotify en el equipo. Esta va en clip de 30 s.', err:'Spotify no respondió: esta canción va en clip de 30 s.'}[AU.fell];
      if(H.lastFell !== AU.fell || Date.now() - (H.lastFellAt||0) > 60000) toast(msg, 5000); H.lastFell = AU.fell; H.lastFellAt = Date.now(); }
    if(AU.fell === 'sesion') H.set.audio = 'clip';
    hBegin();
  }catch(e){
    if(!H || H.k !== k) return;
    if(e.nf && tries < 6){ H.k++; return hNextSong(true, tries+1); }   // no está en el catálogo: otra
    if(e.gesture){ H.audioErr = 'gesture'; push(); return; }
    H.audioErr = e.status === 404 ? 'nodev' : (e.status === 403 ? 'premium' : (e.message||'error')); push();
  }
}
const roundSecs = () => H.cur && H.cur.flash ? 12 : H.set.secs;
function hBegin(){
  const c = H.cur;
  H.phase = 'place'; H.audioErr = null; c.deadline = Date.now() + roundSecs()*1000;
  hMarkSeen([c.song.id]);
  if(H.set.intro && !c.flash){ c.introOpen = true; const k = c.k; later(() => { if(H.cur.k === k && H.cur.introOpen && H.phase === 'place'){ AU.pause(); push(); } }, 3500); }
  later(hTimeUp, roundSecs()*1000 + 300);
  prefetch(); push();
}
function pickDistinct(main, pool, key, n){
  const used = new Set([key(main)]), out = [main];
  for(const s of pool){ const kk = key(s); if(kk && !used.has(kk)){ used.add(kk); out.push(s); } if(out.length === n) break; }
  return out;
}
function optsFor(song){
  const near = shuffle(BANK.filter(s => Math.abs(s.y - song.y) <= 12 && ((s.o !== 'i') === (song.o !== 'i'))));
  const pool = near.concat(shuffle(BANK));
  const art = pickDistinct(song, pool, s => norm(firstArtist(s.a)), 4).map(s => s.a);
  const tit = pickDistinct(song, pool, s => norm(stripTitle(s.t)), 4).map(s => s.t);
  return {a:shuffle(art), t:shuffle(tit)};
}
const okSlot = (tl, slot, y) => slot != null && slot >= 0 && slot <= tl.length && (slot === 0 || tl[slot-1].y <= y) && (slot === tl.length || tl[slot].y >= y);
const correctSlot = (tl, y) => { let i = 0; while(i < tl.length && tl[i].y <= y) i++; return i; };
const insertSorted = (tl, s) => tl.splice(correctSlot(tl, s.y), 0, s);
function turnPlayer(){ return H.players.find(p=>p.pid===H.cur.turn); }
/* quiénes ubican la canción en esta ronda */
function placers(){
  const c = H.cur; if(!c) return [];
  if(c.turn) return H.players.filter(p => p.pid === c.turn);
  return playing().filter(p => p.online);
}
const isPlacer = pid => placers().some(p => p.pid === pid);
const allowSlotsFor = (tl, y) => { const d = Math.floor(y/10)*10, ok = [];
  for(let i=0;i<=tl.length;i++){ const lo = i ? tl[i-1].y : -1e9, hi = i < tl.length ? tl[i].y : 1e9; if(lo <= d+9 && hi >= d) ok.push(i); } return ok; };
function spend(p, n){ if(isCoop()){ if(H.coop.lives < n) return false; H.coop.lives -= n; return true; } if(p.tokens < n) return false; p.tokens -= n; return true; }
const wallet = p => isCoop() ? H.coop.lives : p.tokens;

/* --- acciones (del anfitrión y de los jugadores) --- */
function hAct(pid, m){
  if(!H) return;
  const p = H.players.find(x=>x.pid===pid), c = H.cur;
  const isHost = pid === HOST;
  const placing = c && H.phase === 'place' && plays(p) && isPlacer(pid) && c.by[pid] === undefined;
  switch(m.t){
    case 'sel': {   // elección provisoria: lugar, respuestas, año y apuesta
      if(!c || !plays(p) || !['place','challenge'].includes(H.phase)) return;
      if(isPts() && (H.phase !== 'place' || c.by[pid] !== undefined)) return;
      if(m.slot != null && placing){ const slot = m.slot|0; if(slot >= 0 && slot <= tlOf(p).length) c.tent[pid] = slot; }
      const a = c.ans[pid] = c.ans[pid] || {};
      const setOrClear = (k, x) => { if(x == null) return; if((x|0) < 0) delete a[k]; else a[k] = x|0; };
      setOrClear('a', m.a); setOrClear('t', m.ti); setOrClear('y', m.y);
      if(m.slot === -1 && placing) delete c.tent[pid];
      if(m.bet != null && placing && H.set.bet && !isCoop()) c.bet[pid] = Math.max(0, Math.min(3, m.bet|0, p.tokens));
      return;
    }
    case 'place': {
      if(!placing) return;
      const slot = m.slot == null || m.slot < 0 ? null : m.slot|0;
      if(slot != null && slot > tlOf(p).length) return;
      hAct(pid, Object.assign({}, m, {t:'sel'}));
      c.by[pid] = slot; c.at[pid] = Date.now(); if(c.introOpen) c.introBy[pid] = true;
      if(c.turn) return isCoop() ? hReveal() : hAfterPlace();
      push(); return hCheckAll();
    }
    case 'hint': {
      if(!placing || !H.set.hint || c.hint[pid] || !spend(p, 1)) return;
      c.hint[pid] = true; SFX.coin(); push(); return;
    }
    case 'trade': {
      if(!placing || !H.set.trade || !spend(p, 3)) return;
      c.trade[pid] = true; c.by[pid] = correctSlot(tlOf(p), c.song.y); c.at[pid] = Date.now(); SFX.coin();
      if(c.turn) return hReveal();
      push(); return hCheckAll();
    }
    case 'more': {
      if(!c || !c.introOpen || !(placing || isHost)) return;
      c.introOpen = false; AU.resume().catch(()=>{}); push(); return;
    }
    case 'chal': {
      if(H.phase !== 'challenge' || isCoop() || !plays(p) || pid === c.turn || p.tokens < 1 || c.passed[pid] || c.chal.some(x=>x.pid===pid)) return;
      const tl = turnPlayer().tl, slot = m.slot|0;
      if(slot < 0 || slot > tl.length || slot === c.by[c.turn] || c.chal.some(x=>x.slot===slot)) return;
      p.tokens--; c.chal.push({pid, slot}); c.at[pid] = Date.now(); SFX.coin(); push(); return hCheckAll();
    }
    case 'pass': { if(H.phase !== 'challenge' || !c) return; c.passed[pid] = true; push(); return hCheckAll(); }
    case 'skip': {
      if(!placing || !c.turn || !spend(p, 1)) return;
      SFX.coin(); return hNextSong(true);
    }
  }
  if(!isHost) return;
  switch(m.t){
    case 'start': return hStart();
    case 'next': return H.phase === 'reveal' ? (H.cur.over ? hEnd() : hNextSong(false)) : null;
    case 'theme': { H.nextTheme = THEMES[m.th] ? m.th : null; return push(); }
    case 'lvl': { const q = H.players.find(x=>x.pid===m.pid); if(q && H.phase === 'lobby'){ q.lvl = LVL_NEXT[q.lvl||'orig']; push(); } return; }
    case 'lobby': { clearTimers(); AU.stop(); H.phase = 'lobby'; H.cur = null; H.coop = null; H.players = H.players.filter(x=>x.online || x.pid===HOST); H.players.forEach(x=>{ x.spec = x.tv || (x.pid===HOST && !H.hostPlays); x.tl=[]; }); return push(); }
    case 'retry': return H.phase === 'loading' ? (H.audioErr === 'gesture' ? AU.el.play().then(()=>{ AU.playing = true; hBegin(); }).catch(()=>toast('Toca de nuevo para que suene')) : (H.deck.unshift(H.cur.song), H.k++, hNextSong(true))) : null;
    case 'clips': { H.clipOnce = true; H.deck.unshift(H.cur.song); H.k++; return hNextSong(true); }
    case 'swap': { if(!['loading','place'].includes(H.phase)) return; H.k++; return hNextSong(true); }
    case 'end': return hEnd();
  }
}
function hAfterPlace(){
  clearTimers();
  const c = H.cur;
  if(c.trade[c.turn]) return hReveal();
  const eligible = playing().filter(p => p.pid !== c.turn && p.online && p.tokens > 0);
  if(!eligible.length) return hReveal();
  H.phase = 'challenge'; c.deadline = Date.now() + 15000; later(hReveal, 15300); push();
}
function hTimeUp(){
  if(H.phase !== 'place') return;
  const c = H.cur;
  placers().forEach(p => { if(c.by[p.pid] === undefined){ c.by[p.pid] = c.tent[p.pid] ?? null; if(c.by[p.pid] != null && c.introOpen) c.introBy[p.pid] = true; } });
  if(c.turn && !isCoop()) return hAfterPlace();
  hReveal();
}
function hCheckAll(){
  if(!H || !H.cur) return;
  const c = H.cur, act = playing().filter(p=>p.online);
  if(H.phase === 'place' && !c.turn && act.every(p => c.by[p.pid] !== undefined)) return hReveal();
  if(H.phase === 'challenge' && act.filter(p => p.pid !== c.turn && p.tokens > 0 && !c.chal.some(x=>x.pid===p.pid)).every(p => c.passed[p.pid])) return hReveal();
}
/* evalúa la jugada de un jugador sobre una línea */
function judge(p, tl, slot, opt){
  const c = H.cur, s = c.song, a = c.ans[p.pid] || {}, lvl = p.lvl || 'orig';
  const traded = !!(opt && opt.traded);
  const placeOk = traded || okSlot(tl, slot, s.y);
  const artOk = a.a != null && c.opts.a[a.a] === s.a, titOk = a.t != null && c.opts.t[a.t] === s.t;
  const yExact = a.y === s.y, yNear = a.y != null && Math.abs(a.y - s.y) <= 2;
  let card = placeOk, miss = '';
  if(!traded && placeOk && lvl !== 'orig' && !(artOk && titOk)){ card = false; miss = 'le faltó el artista o el título'; }
  if(!traded && card && lvl === 'exp' && !yExact){ card = false; miss = 'le faltó el año exacto'; }
  return {placeOk, card, artOk, titOk, yExact, yNear, miss, traded};
}
function hReveal(){
  if(!['place','challenge'].includes(H.phase)) return;
  clearTimers();
  const c = H.cur, s = c.song, set = H.set, coop = isCoop();
  const res = {ok:{}, card:{}, got:[], why:{}, delta:{}, miss:{}, quizOk:[]};
  const note = (pid, t) => (res.why[pid] = res.why[pid] || []).push(t);
  const give = (p, n, why) => { if(!n) return; if(coop){ const b = H.coop.lives; H.coop.lives = Math.max(0, Math.min(TOK_CAP, b + n)); n = H.coop.lives - b; } else { const b = p.tokens; p.tokens = Math.max(0, Math.min(TOK_CAP, b + n)); n = p.tokens - b; } if(n){ res.delta[p.pid] = (res.delta[p.pid]||0) + n; note(p.pid, (n>0?'+':'')+n+' '+(coop?(Math.abs(n)===1?'vida':'vidas'):(Math.abs(n)===1?'ficha':'fichas'))+' '+why); } };
  res.prevTl = {}; playing().forEach(p => { res.prevTl[p.pid] = tlOf(p).slice(); });
  if(isPts()) return hRevealPts(res);
  const J = {};
  const ps = placers();
  res.passed = {}; Object.keys(c.by).forEach(pid => { if(c.by[pid] === null) res.passed[pid] = true; });
  ps.forEach(p => { J[p.pid] = judge(p, tlOf(p), c.by[p.pid], {traded:c.trade[p.pid]}); res.ok[p.pid] = c.by[p.pid] == null ? null : J[p.pid].placeOk; res.card[p.pid] = J[p.pid].card; if(J[p.pid].miss) res.miss[p.pid] = J[p.pid].miss; });
  if(c.turn && !coop){
    const tp = turnPlayer();
    c.chal.forEach(x => { const q = H.players.find(y=>y.pid===x.pid); J[x.pid] = judge(q, tp.tl, x.slot); res.ok[x.pid] = J[x.pid].placeOk; res.card[x.pid] = J[x.pid].card; if(J[x.pid].miss) res.miss[x.pid] = J[x.pid].miss; });
    res.correct = correctSlot(tp.tl, s.y);
    if(J[tp.pid].card) res.got.push(tp.pid);
    else { const w = c.chal.slice().sort((a,b)=>(c.at[a.pid]||0)-(c.at[b.pid]||0)).find(x => J[x.pid].card); if(w){ res.got.push(w.pid); res.stolen = true; } }
    H.ti = (H.ti + 1) % H.order.length;
  } else if(coop){
    const tp = turnPlayer();
    if(J[tp.pid].card) res.got.push(tp.pid);
    else if(!c.trade[tp.pid]) give(tp, -1, 'por el error');
    H.ti = (H.ti + 1) % H.order.length;
  } else {
    // A la vez (y relámpago): la carta es para UNA persona, la que acertó más rápido
    res.race = true;
    const w = ps.filter(p => J[p.pid].card).sort((a,b) => (c.at[a.pid]||9e15) - (c.at[b.pid]||9e15))[0];
    if(w) res.got.push(w.pid);
  }
  // cartas a las líneas
  res.got.forEach(pid => { const q = H.players.find(x=>x.pid===pid); insertSorted(tlOf(q), s); });
  // fichas: apuestas, año, intro, bonus artista + título
  ps.forEach(p => { const j = J[p.pid], lvl = p.lvl || 'orig';
    const b = c.bet[p.pid]|0; if(b && !coop && c.by[p.pid] != null && !j.traded) give(p, j.card ? b : -b, j.card ? 'por la apuesta' : 'perdidas en la apuesta');
    if(set.year && lvl === 'orig' && !j.traded){ if(j.yExact) give(p, 2, 'por el año exacto'); else if(j.yNear) give(p, 1, 'por quedar cerca del año'); }
    if(set.intro && c.introBy[p.pid] && j.card && !j.traded) give(p, 1, 'por adivinar con la intro');
  });
  if(set.quiz) playing().forEach(p => { if((p.lvl||'orig') !== 'orig' && !coop) return; const a = c.ans[p.pid]; if(!a) return;
    const j = J[p.pid] || judge(p, tlOf(p), null);
    if(j.artOk && j.titOk){ res.quizOk.push(p.pid); if(!coop || p.pid === c.turn) give(p, 1, 'por artista y título'); } });
  // detalle de cada jugador: lugar, artista, título y año (para el resumen de la ronda)
  res.det = {};
  const askAT = p => set.quiz || ((p.lvl||'orig') !== 'orig' && !coop), askY = p => set.year || (p.lvl||'orig') === 'exp';
  const detOf = (p, j, role) => { const a = c.ans[p.pid] || {};
    return {role, pl: j == null ? null : res.got.includes(p.pid) ? 'win' : res.passed[p.pid] ? 'pass' : res.ok[p.pid] == null ? 'none' : j.placeOk ? (j.miss ? 'miss' : 'ok') : 'bad',
      a: askAT(p) ? (a.a == null ? null : j && j.artOk || (!j && c.opts.a[a.a] === s.a) ? 1 : 0) : undefined,
      t: askAT(p) ? (a.t == null ? null : j && j.titOk || (!j && c.opts.t[a.t] === s.t) ? 1 : 0) : undefined,
      y: askY(p) ? (a.y == null ? null : a.y === s.y ? 2 : Math.abs(a.y - s.y) <= 2 ? 1 : 0) : undefined, at:c.at[p.pid]||null}; };
  ps.forEach(p => { res.det[p.pid] = detOf(p, J[p.pid], 'turn'); });
  (c.chal||[]).forEach(x => { const q = H.players.find(y=>y.pid===x.pid); res.det[x.pid] = detOf(q, J[x.pid], 'chal'); });
  if(!coop) playing().forEach(p => { if(!res.det[p.pid] && c.ans[p.pid]) res.det[p.pid] = detOf(p, null, 'quiz'); });
  c.res = res; c.art = AU.art; H.phase = 'reveal';
  if(c.introOpen){ c.introOpen = false; AU.resume().catch(()=>{}); }
  if(coop){ c.coopWin = H.coop.tl.length >= set.goal; c.coopLose = H.coop.lives <= 0; c.over = c.coopWin || c.coopLose; c.winners = []; }
  else { c.winners = playing().filter(p => p.tl.length >= set.goal).map(p=>p.pid); c.over = c.winners.length > 0; }
  push();
  H.players.forEach(p => { if(!plays(p)) return; const good = coop ? res.got.length > 0 : res.got.includes(p.pid); const tried = coop || res.ok[p.pid] != null;
    if(p.pid === HOST){ if(good) SFX.ok(); else if(tried) SFX.bad(); } else if(p.conn) p.conn.send({t:'fx', s: good ? 'ok' : tried ? 'bad' : null}); });
}
/* modo Por puntos: cada categoría suma o resta lo mismo; la carta es para el mejor de la ronda */
function hRevealPts(res){
  const c = H.cur, s = c.song, ps = placers();
  res.sc = {};
  ps.forEach(p => {
    const a = c.ans[p.pid] || {}, slot = c.by[p.pid], tl = tlOf(p);
    const sc = {place:null, a:null, t:null, y:null, card:0, intro:0};
    if(slot != null) sc.place = okSlot(tl, slot, s.y) ? PTS.place : -PTS.place;
    if(a.a != null) sc.a = c.opts.a[a.a] === s.a ? PTS.a : -PTS.a;
    if(a.t != null) sc.t = c.opts.t[a.t] === s.t ? PTS.t : -PTS.t;
    if(a.y != null) sc.y = a.y === s.y ? PTS.y : Math.abs(a.y - s.y) <= 2 ? PTS.near : -PTS.y;
    if(H.set.intro && c.introBy[p.pid] && sc.place > 0) sc.intro = 1;
    sc.round = (sc.place||0) + (sc.a||0) + (sc.t||0) + (sc.y||0) + sc.intro;
    sc.at = c.at[p.pid] || 9e15;
    res.sc[p.pid] = sc; res.ok[p.pid] = slot == null ? null : sc.place > 0;
  });
  // la carta: más puntos en la ronda (y más de 0); empate, el que confirmó primero
  const best = ps.filter(p => res.sc[p.pid].round > 0).sort((x,y) => res.sc[y.pid].round - res.sc[x.pid].round || res.sc[x.pid].at - res.sc[y.pid].at)[0];
  if(best){ res.got.push(best.pid); res.sc[best.pid].card = PTS.card; res.sc[best.pid].round += PTS.card; insertSorted(best.tl, s); best.cards = (best.cards||0) + 1;
    const tie = ps.filter(p => p !== best && res.sc[p.pid].round === res.sc[best.pid].round - PTS.card);
    if(tie.length) res.tieFast = true; }
  ps.forEach(p => { const before = p.pts||0; p.pts = Math.max(0, before + res.sc[p.pid].round); res.sc[p.pid].total = p.pts; });
  c.res = res; c.art = AU.art; H.phase = 'reveal';
  if(c.introOpen){ c.introOpen = false; AU.resume().catch(()=>{}); }
  c.winners = []; c.over = H.round >= H.set.songs || !H.deck.length;
  push();
  H.players.forEach(p => { if(!plays(p)) return; const r = res.sc[p.pid]; if(!r) return; const good = res.got.includes(p.pid) ? 'ok' : r.round < 0 ? 'bad' : null;
    if(p.pid === HOST){ if(good === 'ok') SFX.ok(); else if(good === 'bad') SFX.bad(); } else if(p.conn) p.conn.send({t:'fx', s:good}); });
}
function hEnd(){
  clearTimers(); AU.stop(); H.phase = 'end';
  H.rank = isPts() ? playing().map(p => ({pid:p.pid, name:p.name, n:p.tl.length, tokens:p.tokens, pts:p.pts||0, cards:p.cards||0})).sort((a,b) => b.pts - a.pts || b.cards - a.cards)
    : playing().map(p => ({pid:p.pid, name:p.name, n:p.tl.length, tokens:p.tokens})).sort((a,b) => b.n - a.n || b.tokens - a.tokens);
  push();
  if(H.players.find(x=>x.pid===HOST)) SFX.win();
  H.players.forEach(p => { if(p.conn) p.conn.send({t:'fx', s:'win'}); });
}
const pubCard = s => ({id:s.id, y:s.y, t:s.t, a:s.a});
function viewFor(pid){
  const p = H.players.find(x=>x.pid===pid), c = H.cur, ph = H.phase, set = H.set;
  const v = {code:H.code, phase:ph, k:H.k, isHost:pid===HOST, at:Date.now(),
    me: p ? {pid, name:p.name, tokens:p.tokens, pts:p.pts||0, tl:(p.tl||[]).map(pubCard), plays:plays(p), tv:p.tv, lvl:p.lvl||'orig'} : null,
    set:{mode:set.mode, goal:set.goal, secs:set.secs, quiz:set.quiz, tokens:set.tokens, audio:set.audio, year:set.year, bet:set.bet, hint:set.hint, trade:set.trade, intro:set.intro, flash:set.flash, songs:set.songs},
    players:H.players.filter(x => !x.tv && (plays(x) || ph === 'lobby')).map(x => ({pid:x.pid, name:x.name, online:x.online, tokens:x.tokens, pts:x.pts||0, cards:x.cards||0, plays:plays(x), host:x.pid===HOST, lvl:x.lvl||'orig', tl:x.tl.map(pubCard)})),
    coop:H.coop ? {tl:H.coop.tl.map(pubCard), lives:H.coop.lives} : null, nextTheme:H.nextTheme ? THEMES[H.nextTheme] : null};
  if(c && ['loading','place','challenge','reveal'].includes(ph)){
    const placing = ph === 'place' && isPlacer(pid) && c.by[pid] === undefined;
    const cv = v.cur = {turn:c.turn, flash:c.flash, theme:c.theme, left:c.deadline ? c.deadline - Date.now() : null, total:ph==='challenge' ? 15000 : roundSecs()*1000,
      placers:placers().map(x=>x.pid), placed:Object.keys(c.by).filter(k=>c.by[k]!=null), done:Object.keys(c.by), placing, round:H.round, rounds:set.songs,
      mine:c.by[pid] ?? null, tent:c.tent[pid] ?? null, my:Object.assign({bet:c.bet[pid]||0}, c.ans[pid]||{}),
      opts:c.opts, hint:c.hint[pid] ? {dec:Math.floor(c.song.y/10)*10, allow:allowSlotsFor(p ? tlOf(p) : [], c.song.y)} : null,
      introOpen:c.introOpen, traded:!!c.trade[pid],
      chal:c.chal.map(x=>({pid:x.pid, slot:x.slot})), passed:!!c.passed[pid]};
    if(c.turn && ph !== 'place') cv.turnSlot = c.by[c.turn];
    if(ph === 'reveal'){ cv.song = Object.assign(pubCard(c.song), {art:c.art});
      const r = c.res; cv.res = {sc:r.sc, tieFast:!!r.tieFast, ok:r.ok, card:r.card, got:r.got, why:r.why, miss:r.miss, quizOk:r.quizOk, stolen:!!r.stolen, race:!!r.race, passed:r.passed||{}, det:r.det||null, by:c.by, traded:c.trade, prevTl:Object.fromEntries(Object.entries(r.prevTl).map(([k,t])=>[k,t.map(pubCard)]))};
      cv.answer = {a:c.song.a, t:c.song.t}; cv.winners = c.winners; cv.over = !!c.over; cv.coopWin = !!c.coopWin; cv.coopLose = !!c.coopLose; }
  }
  if(ph === 'end'){ v.rank = H.rank; v.coopEnd = H.coop ? {win:H.coop.tl.length >= set.goal, n:H.coop.tl.length} : null; }
  if(pid === HOST){ v.audio = {err:H.audioErr, playing:AU.playing, kind:AU.kind}; v.deckLeft = H.deck ? H.deck.length : 0; v.hostPlays = H.hostPlays; v.lobbySet = set; v.nextThemeKey = H.nextTheme; }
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
const UI = {k:-1, sel:null, ans:{}, fxK:-1, revK:-1};
function afterFx(v){
  const cur = v.cur, me = v.me || {};
  // aviso de turno cuando arranca cada canción
  if(v.phase === 'place' && cur && UI.fxK !== v.k){
    UI.fxK = v.k;
    if(v.set.mode === 'puntos') turnFx(cur.theme || 'Canción '+cur.round+' de '+cur.rounds, '¡A responder!', 'var(--sky)');
    else if(cur.flash) turnFx(cur.theme || 'Todos a la vez, 12 segundos', '¡Ronda relámpago!', 'var(--orange)');
    else if(cur.turn){ const tp = v.players.find(p=>p.pid===cur.turn), mine = tp && isMe(v, tp.pid);
      turnFx(cur.theme || (mine ? 'Te toca' : 'Turno de'), mine ? '¡Tu turno!' : tp ? tp.name : '', mine ? 'var(--sun)' : AVC[Math.max(0, v.players.indexOf(tp)) % AVC.length]);
      if(mine) vibrate([30,60,30]); }
    else turnFx(cur.theme || 'Suena la canción', '¡Todos a la vez!', 'var(--mint)');
  }
  // año que corre como odómetro en el revelado
  if(v.phase === 'reveal' && UI.revK !== v.k){
    UI.revK = v.k; const el = document.querySelector('[data-odo]');
    if(el && !matchMedia('(prefers-reduced-motion: reduce)').matches){ const y = +el.dataset.odo, y0 = Math.max(1950, y - 40), t0 = performance.now(), D = 900;
      (function step(t){ const p = Math.min(1, (t - t0)/D), e = 1 - Math.pow(1-p, 3); el.textContent = Math.round(y0 + (y - y0)*e); if(p < 1) requestAnimationFrame(step); })(t0); }
    if((me.plays && cur.res.got.includes(me.pid)) || (v.coop && cur.res.got.length)) confetti(60);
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
const tokShort = n => `<span class="tok" title="Fichas para desafiar o usar ayudas" aria-label="${n} fichas"><i></i><b>${n}</b></span>`;
const cardsTag = (n, goal, big) => `<span class="cc ${big?'big':''}" title="Cartas ganadas" aria-label="${n} cartas"><i></i><b>${n}${goal ? `<small>/${goal}</small>` : ''}</b></span>`;
const legendHTML = (v) => `<p class="legend"><span class="cc"><i></i></span>cartas ganadas${v && v.coop ? '' : `<span class="tok"><i></i></span>fichas (para desafiar)`}</p>`;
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
  if(v.k !== UI.k){ UI.k = v.k; UI.sel = null; UI.ans = {}; }
  const me = v.me || {}, cur = v.cur, mine = v.players.find(p=>isMe(v,p.pid));
  const tv = isTV(v); LASTV = v;
  document.body.classList.toggle('tvmode', tv);
  if(tv){ g.innerHTML = tvHTML(v); bindGame(v); drawTvQr(v); startCd(v); if(v.phase === 'end' && !(v.coopEnd && !v.coopEnd.win)) confetti(); afterFx(v); return; }
  let h = `<div class="gtop"><button class="icon" id="g-exit" aria-label="Salir">${ic('close')}</button><span class="code">${esc(v.code)}</span><span style="flex:1"></span>${me.plays && v.phase!=='lobby' ? (v.coop ? livesHTML(v.coop.lives) : v.set.mode === 'puntos' ? `<span class="ptag"><b>${me.pts||0}</b> pts</span>${cardsTag((me.tl||[]).length)}` : cardsTag((me.tl||[]).length, v.set.goal) + tokShort(me.tokens)) : ''}</div>`;
  if(C && C.lost) h += `<div class="banner">Se cortó la conexión. Reconectando…</div>`;

  if(v.phase === 'lobby') h += lobbyHTML(v);
  else if(v.phase === 'end') h += endHTML(v);
  else h += playHTML(v);

  g.innerHTML = h;
  bindGame(v);
  startCd(v);
  if(v.phase === 'end' && (v.coopEnd ? v.coopEnd.win : (v.rank && v.rank[0] && isMe(v, v.rank[0].pid)))) confetti();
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
const lvlTag = p => p.lvl && p.lvl !== 'orig' ? ` <span class="lvl ${p.lvl}">${LVL[p.lvl]}</span>` : '';
function tvBoardHTML(v){
  if(v.set.mode === 'puntos') return ptsBoard(v, 'tvpts');
  if(v.coop) return `<div class="tvboard"><div class="tbp"><span class="av" style="--avc:var(--mint)">${ic('check')}</span><div class="nm"><b>Equipo</b>${livesHTML(v.coop.lives)}</div><span class="ct">${v.coop.tl.length}<small>/${v.set.goal}</small></span><div class="bar"><i style="width:${Math.min(100,v.coop.tl.length/v.set.goal*100)}%"></i></div></div>
    ${v.players.filter(p=>p.plays).map(p=>`<div class="tbp ${v.cur && p.pid===v.cur.turn?'turn':''}">${avHTML(p.name, v.players.indexOf(p))}<div class="nm"><b>${esc(p.name)}${lvlTag(p)}</b></div></div>`).join('')}</div>`;
  const goal = v.set.goal, turn = v.cur && v.cur.turn, placed = v.cur ? v.cur.placed : [], multi = v.cur && !v.cur.turn && v.phase === 'place';
  return `<div class="tvboard">${v.players.filter(p=>p.plays).sort((a,b)=>b.tl.length-a.tl.length).map(p => `<div class="tbp ${p.pid===turn?'turn':''} ${p.online?'':'off'}">${avHTML(p.name, v.players.indexOf(p))}<div class="nm"><b>${esc(p.name)}${lvlTag(p)}</b>${tokShort(p.tokens)}</div>${multi ? `<span class="ok-dot ${placed.includes(p.pid)?'on':''}">${ic('check')}</span>` : ''}${cardsTag(p.tl.length, goal, true)}<div class="bar"><i style="width:${Math.min(100,p.tl.length/goal*100)}%"></i></div></div>`).join('')}</div>`;
}
function roundTitle(v, tvMode){
  const cur = v.cur, ph = v.phase, me = v.me || {};
  const tp = cur && cur.turn ? v.players.find(p=>p.pid===cur.turn) : null, mineTurn = tp && isMe(v, tp.pid);
  let title = '', sub = '';
  if(ph === 'lobby'){ title = 'Únete a la sala'; sub = 'Escanea el QR o entra a la app con el código'; }
  else if(ph === 'loading'){ title = 'Buscando la canción…'; sub = cur.flash ? 'Ronda relámpago' : tp ? 'Turno de '+tp.name : 'Todos a la vez'; }
  else if(ph === 'place' && v.set.mode === 'puntos'){ title = !tvMode && cur.mine == null && cur.placing ? '¡A responder!' : !tvMode && cur.done.includes(me.pid) ? 'Listo' : 'Canción '+cur.round+' de '+cur.rounds; sub = `${cur.done.length} de ${v.players.filter(p=>p.plays&&p.online).length} ya respondieron`; }
  else if(ph === 'place'){
    if(cur.flash){ title = '¡Ronda relámpago!'; sub = 'El primero que acierte se lleva la carta'; }
    else if(tp){ title = mineTurn && !tvMode ? 'Tu turno' : 'Turno de '+tp.name; sub = v.coop ? (mineTurn && !tvMode ? 'Ubica la canción en la línea del equipo' : tp.name+' ubica la canción en la línea del equipo') : (mineTurn && !tvMode ? 'Ubica la canción en tu línea' : tp.name+' está ubicando la canción'); }
    else { title = !tvMode && cur.mine != null ? 'Listo' : tvMode ? '¡Todos a la vez!' : 'Ubica la canción'; sub = `La carta es para el más rápido que acierte. ${cur.done.length} de ${v.players.filter(p=>p.plays&&p.online).length} ya respondieron`; }
  }
  else if(ph === 'challenge'){ title = !tvMode && mineTurn ? 'Los demás pueden desafiarte' : !tvMode ? '¿Desafías a '+tp.name+'?' : '¿Alguien desafía?'; sub = cur.turnSlot == null ? tp.name+' no alcanzó a ubicarla' : 'Si crees que se equivocó, elige otro lugar en su línea'; }
  else if(ph === 'reveal'){ title = 'Era de '+cur.song.y; sub = tvMode ? cur.song.t+', '+cur.song.a : v.set.mode === 'puntos' ? 'Canción '+cur.round+' de '+cur.rounds : 'Así quedó la ronda'; }
  else if(ph === 'end'){ title = 'Fin de la partida'; }
  if(cur && cur.theme && ph !== 'reveal') sub = cur.theme + (sub ? '. ' + sub : '');
  return {title, sub};
}
function tvHTML(v){
  const cur = v.cur, ph = v.phase;
  const tp = cur && cur.turn ? v.players.find(p=>p.pid===cur.turn) : null;
  const {title, sub} = roundTitle(v, true);
  let h = `<div class="tvtop"><button class="icon" id="g-exit" aria-label="Salir">${ic('close')}</button><div class="wordmark">Rebobina</div><div class="tvtitle"><h2>${esc(title)}</h2>${sub?`<p>${esc(sub)}</p>`:''}</div>${['place','challenge'].includes(ph) ? cdHTML() : ''}<div class="tvjoin"><div><span class="mut">Sala</span><b>${esc(v.code)}</b></div><div class="qrbox" data-qr="96"></div></div></div>`;
  if(C && C.lost) h += `<div class="banner">Se cortó la conexión. Reconectando…</div>`;
  if(ph === 'lobby'){
    h += `<div class="tvgrid lob"><div class="tvmain"><div class="tvhero"><div class="qrbig" data-qr="260"></div><div><p class="mut">Código de la sala</p><div class="giantcode">${esc(v.code)}</div><p class="mut">${esc(joinURL(v.code).replace(/^https?:\/\//,''))}</p></div></div>
      <div class="tvplayers">${v.players.map((p,i)=>`<div class="tvp ${p.online?'':'off'}">${avHTML(p.name,i)}<b>${esc(p.name)}</b>${p.host && !p.plays ? '<span class="mut">pone la música</span>' : lvlTag(p)}</div>`).join('') || '<p class="mut">Esperando jugadores…</p>'}</div></div>
      ${v.isHost ? `<div class="tvside">${hostLobbyHTML(v)}</div>` : `<div class="tvside"><div class="panel"><h3>${esc(modeName(v.set.mode))}</h3><p class="mut">${esc(modeGoal(v))}. Esperando que el anfitrión empiece.</p></div></div>`}</div>`;
    return h;
  }
  if(ph === 'end'){
    const r = v.rank || [], w = r[0];
    let main = '';
    if(v.coopEnd) main = `<svg class="i crown" viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg><div class="giantname">${v.coopEnd.win ? '¡Lo lograron!' : 'Se acabaron las vidas'}</div><p>${v.coopEnd.n} cartas en la línea del equipo</p>${tlRowHTML(v.coop.tl)}`;
    else main = `<svg class="i crown" viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg><p class="mut">Gana</p><div class="giantname">${esc(w?w.name:'—')}</div><p>${w ? (v.set.mode === 'puntos' ? w.pts+' puntos y '+w.cards+' cartas' : w.n+' cartas en la línea') : ''}</p>${w ? tlRowHTML((v.players.find(p=>p.pid===w.pid)||{tl:[]}).tl) : ''}`;
    h += `<div class="tvgrid"><div class="tvmain tvend">${main}</div><div class="tvside">${tvBoardHTML(v)}${v.isHost ? `<button class="main wide" id="g-again">${ic('redo')}Otra partida con la misma sala</button>` : ''}</div></div>`;
    return h;
  }
  let main = '';
  if(ph === 'reveal'){
    const s = cur.song, r = cur.res;
    main += `<div class="tvreveal"><div class="art" ${s.art?`style="background-image:url('${esc(s.art)}')"`:''}>${s.art?'':ic('music')}</div><div><div class="giantyear" data-odo="${s.y}">${s.y}</div><div class="t">${esc(s.t)}</div><div class="a">${esc(s.a)}</div></div></div>`;
    if(v.set.mode === 'puntos'){
      main += `<div class="tvres">${ptsCardLine(v)}</div>` + ptsTableHTML(v).replace('class="scoretab"', 'class="scoretab tv"');
      const w = r.got[0] && v.players.find(p=>p.pid===r.got[0]); if(w) main += `<div class="tvline"><h3>${avHTML(w.name, v.players.indexOf(w))}${esc(w.name)}</h3>${tlRowHTML(w.tl, {newId:s.id})}</div>`;
    } else {
    main += resultRowsHTML(v, true) || `<div class="res tvres">${resultLines(v).map(([c,t])=>`<div class="${c}">${ic(c==='ok'?'check':c==='bad'?'close':'music')}<span>${esc(t)}</span></div>`).join('')}</div>`;
    revealLines(v).forEach(L => { main += `<div class="tvline"><h3>${L.av}${esc(L.title)}</h3>${tlRowHTML(L.tl, L.o)}</div>`; });
    }
  } else if(tp){
    const tags = {}; if(ph !== 'place' && cur.turnSlot != null) tags[cur.turnSlot] = {txt:esc(tp.name)+' la puso aquí', cls:'c'};
    (cur.chal||[]).forEach(x => tags[x.slot] = {txt:ic('swords')+esc(pName(v,x.pid)), cls:'c'});
    main += `<div class="tvnow">${ttHTML(ph!=='loading', 'clamp(230px,21vw,360px)')}<div><p class="mut">${cur.introOpen ? 'Solo la intro… ¿en qué año va?' : 'Suena una canción. ¿En qué año va?'}</p><div class="eq"><i></i><i></i><i></i><i></i></div></div></div>`;
    main += `<div class="tvline big"><h3>${v.coop ? 'Línea del equipo' : avHTML(tp.name, v.players.indexOf(tp))+'Línea de '+esc(tp.name)}</h3>${tlRowHTML(v.coop ? v.coop.tl : tp.tl, {tags, gaps:true})}</div>`;
  } else {
    main += `<div class="tvnow">${ttHTML(ph!=='loading', 'clamp(230px,21vw,360px)')}<div><p class="mut">${v.set.mode === 'puntos' ? 'Ubicación, artista, título y año: cada acierto suma, cada error resta' : cur.flash ? '¡Rápido! El primero que acierte se la lleva' : 'Cada uno ubica la canción en su propia línea'}</p><div class="eq"><i></i><i></i><i></i><i></i></div></div></div>`;
    v.players.filter(p=>p.plays).forEach(p => { main += `<div class="tvline"><h3>${avHTML(p.name, v.players.indexOf(p))}${esc(p.name)}${(v.set.mode === 'puntos' ? cur.done : cur.placed).includes(p.pid)?` <span class="okt">${v.set.mode === 'puntos' ? 'ya respondió' : 'ya la ubicó'}</span>`:''}</h3>${tlRowHTML(p.tl)}</div>`; });
  }
  h += `<div class="tvgrid"><div class="tvmain">${main}</div><div class="tvside">${tvBoardHTML(v)}${v.isHost ? hostBarHTML(v) : ''}</div></div>`;
  return h;
}

/* ====================== SALA ====================== */
const modeName = m => ({turnos:'Por turnos, con desafíos', todos:'Todos a la vez', puntos:'Por puntos', coop:'Cooperativo'}[m] || m);
const modeGoal = v => v.set.mode === 'coop' ? `Juntos tienen que llegar a ${v.set.goal} cartas sin perder las vidas` : v.set.mode === 'puntos' ? `${v.set.songs} canciones. Gana quien sume más puntos` : `Gana quien junte ${v.set.goal} cartas`;
function extrasList(s){
  const x = [];
  if(s.mode === 'puntos'){ if(s.intro) x.push('Adivina la intro'); return x; }
  if(s.quiz) x.push('Bonus por artista y título'); if(s.year) x.push('Año exacto'); if(s.bet && s.mode !== 'coop') x.push('Doble o nada');
  if(s.hint) x.push('Pista pagada'); if(s.trade) x.push('Canje de 3 fichas'); if(s.intro) x.push('Adivina la intro');
  if(s.flash && s.mode === 'turnos') x.push('Ronda relámpago cada '+s.flash); return x;
}
const PTS_TABLE = `<table class="ptab"><tr><th></th><th>Acierto</th><th>Error</th></tr><tr><td>Ubicación en tu línea</td><td class="p">+2</td><td class="n">−2</td></tr><tr><td>Artista</td><td class="p">+1</td><td class="n">−1</td></tr><tr><td>Título</td><td class="p">+1</td><td class="n">−1</td></tr><tr><td>Año exacto (o a ±2 años)</td><td class="p">+2 (+1)</td><td class="n">−2</td></tr><tr><td>Carta de la ronda</td><td class="p">+1</td><td></td></tr></table><p class="mut small">Lo que dejas en blanco vale 0. La carta se la lleva quien suma más en la ronda (empate: el más rápido). El total nunca baja de 0.</p>`;
function lobbyHTML(v){
  let h = `<div class="panel lobby"><div class="row" style="align-items:center"><div><p class="mut small">Código de la sala</p><div class="bigcode">${esc(v.code)}</div>${v.isHost ? `<button class="ghost" id="g-share" style="margin-top:10px">${ic('share')}Invitar</button>` : ''}</div>${v.isHost ? `<div class="qr" id="qr"></div>` : ''}</div></div>`;
  h += `<div class="panel"><h3>Jugadores</h3>${v.isHost && v.set.mode !== 'puntos' ? '<p class="mut small" style="margin-top:-6px">Toca el nivel de cada uno para cambiarlo: Original, Pro o Expert.</p>' : ''}<div class="plist">${v.players.map(p => `<div class="pl ${p.online?'':'off'}">${avHTML(p.name, v.players.indexOf(p))}<span class="n">${esc(p.name)}${isMe(v,p.pid)?' (tú)':''}</span>${p.host && !p.plays ? `<span class="h">Pone la música</span>` : v.set.mode === 'puntos' ? '' : v.isHost ? `<button class="lvlbtn ${p.lvl}" data-lvl="${esc(p.pid)}">${LVL[p.lvl]}</button>` : `<span class="lvl ${p.lvl}">${LVL[p.lvl]}</span>`}</div>`).join('')}</div></div>`;
  if(v.isHost) h += hostLobbyHTML(v);
  else { const ex = extrasList(v.set); h += `<div class="panel"><h3>${esc(modeName(v.set.mode))}</h3><p>${esc(modeGoal(v))}.</p>${v.set.mode === 'puntos' ? PTS_TABLE : ''}${ex.length ? `<p class="mut small">Desafíos: ${esc(ex.join(', '))}.</p>` : ''}${v.me && v.me.lvl !== 'orig' ? `<p class="small">Tu nivel: <b>${LVL[v.me.lvl]}</b>. ${v.me.lvl==='pro' ? 'Para ganar la carta también tienes que acertar artista y título.' : 'Para ganar la carta tienes que acertar artista, título y el año exacto.'}</p>` : ''}<p class="mut small">Esperando que el anfitrión empiece la partida.</p></div>`; }
  return h;
}
function hostLobbyHTML(v){
  const s = v.lobbySet, pls = getPls(), pool = songPool(s).length;
  const decs = [1950,1960,1970,1980,1990,2000,2010,2020];
  const seg = (key, opts) => `<div class="seg" data-set="${key}">${opts.map(([val,txt]) => `<button class="${String(s[key])===String(val)?'on':''}" data-v="${val}">${txt}</button>`).join('')}</div>`;
  const tog = (key, title, desc) => `<div class="toggle"><span>${title}<br><span class="mut small">${desc}</span></span><button class="sw ${s[key]?'on':''}" data-tog="${key}" aria-label="${title}"></button></div>`;
  const coop = s.mode === 'coop', pts = s.mode === 'puntos';
  let h = `<div class="panel"><h3>Modo</h3>${seg('mode', [['turnos','Turnos'],['todos','A la vez'],['puntos','Puntos'],['coop','Coop']])}
    <p class="mut small">${s.mode==='turnos' ? 'Cada uno en su turno. Los demás pueden desafiar con fichas y robar la carta.' : s.mode==='todos' ? 'Todos ubican la misma canción en su línea a la vez. Nadie espera.' : pts ? 'Todos responden a la vez ubicación, artista, título y año. Cada acierto suma y cada error resta lo mismo.' : 'Todos arman una sola línea, por turnos. Cada error cuesta una vida.'}</p>`;
  if(pts){
    h += `<div class="row"><label class="fld">Canciones<select data-num="songs">${[10,15,20,25].map(n=>`<option ${s.songs===n?'selected':''} value="${n}">${n}</option>`).join('')}</select></label>
      <label class="fld">Tiempo<select data-num="secs">${[20,30,45,60,90].map(n=>`<option ${s.secs===n?'selected':''} value="${n}">${n} s</option>`).join('')}</select></label></div>${PTS_TABLE}</div>`;
    h += `<div class="panel"><h3>Desafíos</h3>${tog('intro', 'Adivina la intro', 'Suenan solo 3 segundos. Si la ubicas bien sin pedir más, +1 punto')}
      <p class="mut small">Durante la partida puedes lanzar rondas temáticas (solo chilenas, solo los 80…) desde el botón de siguiente canción.</p></div>`;
  } else { h += `
    <div class="row"><label class="fld">Meta (cartas)<select data-num="goal">${[5,7,10,12,15].map(n=>`<option ${s.goal===n?'selected':''} value="${n}">${n}</option>`).join('')}</select></label>
    <label class="fld">Tiempo<select data-num="secs">${[20,30,45,60,90].map(n=>`<option ${s.secs===n?'selected':''} value="${n}">${n} s</option>`).join('')}</select></label>
    <label class="fld">${coop?'Vidas':'Fichas'}<select data-num="tokens">${(coop?[1,2,3,4,5]:[0,1,2,3,4,5]).map(n=>`<option ${s.tokens===n?'selected':''} value="${n}">${n}</option>`).join('')}</select></label></div>
    ${coop ? '' : '<p class="mut small">Pro parte con 5 fichas y Expert con 3, como en el juego original, y no ganan fichas nuevas.</p>'}</div>`;
  h += `<div class="panel"><h3>Desafíos</h3>
    ${tog('quiz', 'Artista y título', 'Mientras suena, elegir quién canta y cómo se llama. Acertar ambos da una ficha')}
    ${tog('year', 'Año exacto', 'Elegir el año: 2 fichas si es exacto, 1 si quedas a 2 años o menos')}
    ${coop ? '' : tog('bet', 'Doble o nada', 'Apostar hasta 3 fichas antes de confirmar: si aciertas las ganas, si fallas las pierdes')}
    ${tog('hint', 'Pista pagada', 'Por 1 ficha te dice la década y oculta los lugares imposibles')}
    ${tog('trade', 'Canje de 3 fichas', 'Cambiar 3 fichas por la carta, sin adivinar')}
    ${tog('intro', 'Adivina la intro', 'Suenan solo 3 segundos. Si la ubicas sin pedir más, ganas una ficha extra')}
    ${s.mode === 'turnos' ? `<div class="toggle"><span>Ronda relámpago<br><span class="mut small">Todos a la vez con 12 segundos: el primero que acierta se la lleva</span></span><select data-num="flash" style="width:auto">${[[0,'No'],[3,'Cada 3'],[5,'Cada 5'],[8,'Cada 8']].map(([n,t])=>`<option ${s.flash===n?'selected':''} value="${n}">${t}</option>`).join('')}</select></div>` : ''}
    <p class="mut small">Durante la partida puedes lanzar rondas temáticas (solo chilenas, solo los 80…) desde el botón de siguiente canción.</p></div>`;
  }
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

/* ====================== JUGADA ====================== */
const livesHTML = n => `<span class="lives" aria-label="${n} vidas">${Array.from({length:Math.max(n,0)},()=>`<svg class="i" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>`).join('') || '—'}</span>`;
const myWallet = v => v.coop ? v.coop.lives : (v.me ? v.me.tokens : 0);
function answersHTML(v, mode){   // mode: 'need' (obligatorio por nivel), 'bonus'
  const cur = v.cur, my = Object.assign({}, cur.my, UI.ans), o = cur.opts;
  const head = mode === 'pts' ? `<h3>Artista y título</h3><p class="mut small sub">Cada uno: +1 si aciertas, −1 si fallas. Toca de nuevo para dejarlo en blanco (0).</p>` : mode === 'need' ? `<h3>Artista y título</h3><p class="mut small sub">En tu nivel ${LVL[v.me.lvl]} tienes que acertar los dos para quedarte con la carta.</p>`
    : `<h3>Bonus: artista y título</h3><p class="mut small sub">Si aciertas los dos ganas ${v.coop ? 'una vida' : 'una ficha'}. Puedes cambiar tu respuesta hasta que se revele.</p>`;
  return `<div class="panel sec">${head}<p class="qlab">¿Quién canta?</p><div class="quiz">${o.a.map((x,i)=>`<button data-qa="a:${i}" class="${my.a===i?'pick':''}">${esc(x)}</button>`).join('')}</div>
    <p class="qlab">¿Cómo se llama?</p><div class="quiz">${o.t.map((x,i)=>`<button data-qa="t:${i}" class="${my.t===i?'pick':''}">${esc(x)}</button>`).join('')}</div></div>`;
}
function yearHTML(v, need){
  const my = Object.assign({}, v.cur.my, UI.ans), y = my.y ?? null, pts = v.set.mode === 'puntos';
  return `<div class="panel sec"><h3>${pts ? 'Año' : need ? 'Año exacto' : 'Bonus: el año exacto'}</h3><p class="mut small sub">${pts ? '+2 si es exacto, +1 si quedas a 2 años o menos, −2 si no.' : need ? 'En nivel Expert tienes que acertar el año para quedarte con la carta.' : '2 fichas si es exacto, 1 si quedas a 2 años o menos.'}</p>
    <div class="yearpick"><button class="icon" data-ystep="-1" aria-label="Un año menos">${ic('back')}</button><output id="yout">${y ?? '¿?'}</output><button class="icon" data-ystep="1" aria-label="Un año más" style="transform:scaleX(-1)">${ic('back')}</button></div>
    <input type="range" id="yrange" min="1950" max="2026" step="1" value="${y ?? 1990}" aria-label="Año">${pts && y != null ? `<button class="ghost" id="g-yclear" style="min-height:40px">Dejar el año en blanco</button>` : ''}</div>`;
}
function betHTML(v){
  const my = Object.assign({}, v.cur.my, UI.ans), b = my.bet|0, max = Math.min(3, v.me.tokens);
  return `<div class="panel sec"><h3>Doble o nada</h3><p class="mut small sub">Si aciertas ganas lo que apuestes. Si fallas, lo pierdes.</p><div class="seg">${[0,1,2,3].filter(n=>n<=max).map(n=>`<button data-bet="${n}" class="${b===n?'on':''}">${n ? n+' ficha'+(n>1?'s':'') : 'No apuesto'}</button>`).join('')}</div></div>`;
}
function toolsHTML(v){
  const cur = v.cur, s = v.set, w = myWallet(v), unit = v.coop ? 'vida' : 'ficha', units = v.coop ? 'vidas' : 'fichas', b = [];
  if(cur.introOpen) b.push(`<button class="hot" id="g-more">${ic('play')}Escuchar más</button>`);
  if(s.hint && !cur.hint && w >= 1) b.push(`<button id="g-hint">${ic('help')}Pista (1 ${unit})</button>`);
  if(s.trade && w >= 3) b.push(`<button id="g-trade">${ic('check')}Canjear 3 ${units}</button>`);
  if(cur.turn && !cur.flash && w >= 1) b.push(`<button class="ghost" id="g-skip">${ic('skip')}Saltar (1 ${unit})</button>`);
  return b.length ? `<div class="tools">${b.join('')}</div>` : '';
}
function playHTML(v){
  const me = v.me || {}, cur = v.cur, ph = v.phase, s = v.set;
  const tp = cur && cur.turn ? v.players.find(p=>p.pid===cur.turn) : null;
  const mine = v.players.find(p=>isMe(v,p.pid));
  const myTl = v.coop ? v.coop.tl : mine ? mine.tl : [];
  const {title, sub} = roundTitle(v, false);
  const lvl = me.lvl || 'orig';
  const mineNow = cur && (cur.placing || (ph === 'challenge' && tp && !isMe(v,tp.pid) && me.plays && me.tokens > 0 && !cur.passed && !cur.chal.some(x=>isMe(v,x.pid))));
  let h = `<div class="status ${mineNow?'mine':''} ${cur && cur.flash ? 'flash' : ''}">${ph==='reveal' ? '' : `<div class="vinyl ${ph==='loading'?'':'spin'}"><div class="lbl"><b>R</b></div></div>`}<div class="who"><h3>${esc(title)}</h3><p>${esc(sub)}</p></div>${['place','challenge'].includes(ph) ? cdHTML() : ph==='loading' ? '<div class="eq"><i></i><i></i><i></i><i></i></div>' : ''}</div>`;
  if(v.coop && ph !== 'reveal') h += `<div class="coopbar">Línea del equipo: <b>${v.coop.tl.length}/${s.goal}</b> ${livesHTML(v.coop.lives)}</div>`;
  if(v.isHost && ph !== 'reveal') h += hostBarHTML(v);
  if(ph === 'loading'){ h += boardHTML(v); return h; }
  if(ph === 'reveal') return h + revealHTML(v);

  const needAns = lvl !== 'orig' && !v.coop;
  const showAns = me.plays && (s.quiz || needAns) && (!v.coop || cur.placing);
  if(ph === 'place' && s.mode === 'puntos' && me.plays){
    const my = Object.assign({}, cur.my, UI.ans);
    if(cur.placing){
      const sel = UI.sel ?? cur.tent, any = sel != null || my.a != null || my.t != null || my.y != null;
      h += `<div class="howto">${ic('here')}<span>Contesta lo que sepas: dónde va en tu línea, artista, título y año. Lo que dejes en blanco vale 0.</span></div>`;
      if(cur.introOpen) h += `<div class="introbar">${ic('music')}<span>Suena solo la intro. Si la ubicas bien sin pedir más, +1 punto.</span><button class="hot" id="g-more" style="min-height:40px;margin-left:auto">Escuchar más</button></div>`;
      h += `<div class="sec"><h3>Ubicación <span class="mut small">(+2 / −2)</span></h3>${tlHTML(myTl, {pick:true, sel})}${sel != null ? `<button class="ghost wide" id="g-unsel" style="min-height:40px;margin-top:8px">No ubicarla (0)</button>` : ''}</div>`;
      h += answersHTML(v, 'pts');
      h += yearHTML(v, false);
      h += `<div class="sticky"><button class="main" id="g-place">${ic('check')}${any ? 'Confirmar' : 'Confirmar sin responder'}</button></div>`;
    } else {
      const o = cur.opts;
      h += `<div class="panel"><h3>Respuesta enviada</h3><div class="mysum"><span>Ubicación</span><b>${cur.mine != null ? (cur.mine === 0 ? 'Al principio' : 'Después de la carta '+cur.mine) : 'En blanco'}</b><span>Artista</span><b>${my.a != null ? esc(o.a[my.a]) : 'En blanco'}</b><span>Título</span><b>${my.t != null ? esc(o.t[my.t]) : 'En blanco'}</b><span>Año</span><b>${my.y != null ? my.y : 'En blanco'}</b></div></div><p class="mut" style="text-align:center">Esperando a los demás…</p>`;
      h += boardHTML(v);
    }
    return h;
  }
  if(ph === 'place'){
    if(cur.placing){
      const sel = UI.sel ?? cur.tent;
      h += `<div class="howto">${ic('here')}<span>${sel==null ? (v.coop ? 'Toca dónde va la canción en la línea del equipo' : 'Toca dónde va la canción en tu línea') : 'Bien. Si quieres, responde lo demás (es opcional) y toca <b>Confirmar</b>'}</span></div>`;
      if(cur.introOpen) h += `<div class="introbar">${ic('music')}<span>Suena solo la intro. Si la ubicas sin pedir más, ganas una ficha extra.</span></div>`;
      h += toolsHTML(v);
      if(cur.hint) h += `<div class="hintbar">${ic('help')}<span>Pista: es de los <b>${cur.hint.dec}</b>. Solo quedan los lugares posibles.</span></div>`;
      const hide = cur.hint ? Array.from({length:myTl.length+1},(_,i)=>i).filter(i=>!cur.hint.allow.includes(i)) : [];
      h += `<div class="sec">${tlHTML(myTl, {pick:true, sel, hide})}</div>`;
      if(showAns) h += answersHTML(v, needAns ? 'need' : 'bonus');
      if(s.year || lvl === 'exp') h += yearHTML(v, lvl === 'exp');
      if(s.bet && !v.coop && me.tokens > 0) h += betHTML(v);
      h += `<div class="sticky"><button class="main" id="g-place">${ic('check')}${sel==null?'Confirmar sin ubicarla':'Confirmar'}</button></div>`;
    } else if(me.plays && cur.placers.includes(me.pid)){
      h += `<div class="sec">${tlHTML(myTl, {tags:{[cur.mine]:{txt:cur.traded ? 'Canjeada' : 'Tu elección', cls:'c'}}})}</div>`;
      h += `<p class="mut" style="text-align:center">Listo. Esperando a los demás…</p>`;
      if(showAns) h += answersHTML(v, needAns ? 'need' : 'bonus');
    } else {
      if(showAns) h += answersHTML(v, needAns ? 'need' : 'bonus');
      if(tp) h += `<div class="sec"><h3>${v.coop ? 'Línea del equipo' : 'Línea de '+esc(tp.name)}</h3>${tlHTML(v.coop ? v.coop.tl : tp.tl)}</div>`;
      if(!v.coop) h += boardHTML(v);
    }
    return h;
  }
  if(ph === 'challenge'){
    const tags = {}; if(cur.turnSlot != null) tags[cur.turnSlot] = {txt:esc(tp.name)+' la puso aquí', cls:'c'};
    cur.chal.forEach(x => tags[x.slot] = {txt:ic('swords')+esc(pName(v,x.pid)), cls:'c'});
    const iChal = cur.chal.find(x=>isMe(v,x.pid));
    const can = me.plays && !isMe(v, tp.pid) && me.tokens > 0 && !iChal && !cur.passed;
    if(can && UI.sel != null && !tags[UI.sel]) h += `<div class="sec">${tlHTML(tp.tl, {tags, pick:true, sel:UI.sel})}</div>`;
    else h += `<div class="sec">${tlHTML(tp.tl, {tags, pick:can})}</div>`;
    if(can) h += `<div class="sticky"><button class="ghost" id="g-pass">Paso</button><button class="main" id="g-chal" ${UI.sel==null?'disabled':''}>${ic('swords')}${UI.sel==null?'Elige otro lugar':'Desafiar'}</button></div>`;
    else if(iChal) h += `<p class="mut">Desafío enviado. Si ${esc(tp.name)} falló y tú acertaste, la carta es tuya.</p>`;
    else if(me.plays && !isMe(v,tp.pid) && me.tokens < 1) h += `<p class="mut">No te quedan fichas para desafiar.</p>`;
    if(me.plays && (s.quiz || needAns)) h += answersHTML(v, needAns ? 'need' : 'bonus');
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
    return `<div class="panel"><p>${esc(msg)}</p><div class="row"><button class="main" id="g-retry">${ic(a.err==='gesture'?'play':'redo')}${a.err==='gesture'?'Que suene':'Reintentar'}</button>${v.set.audio==='spotify'?`<button class="ghost" id="g-clips">Esta en clip</button>`:''}</div></div>`;
  }
  if(ph === 'reveal'){
    const end = v.cur.over;
    const th = end ? '' : `<label class="fld themepick">Próxima ronda<select id="g-theme"><option value="">Normal</option>${Object.entries(THEMES).map(([k,t])=>`<option value="${k}" ${v.nextThemeKey===k?'selected':''}>${t}</option>`).join('')}</select></label>`;
    return `<div class="sticky stack" style="order:99">${th}<button class="main" id="g-next">${ic(end?'check':'next')}${end?'Ver el resultado':'Siguiente canción'}</button></div>`;
  }
  if(['place','challenge'].includes(ph)) return `<div class="hostbar">${v.cur.introOpen ? `<button class="hot" id="g-more">${ic('play')}Más</button>` : `<button id="g-pp">${ic(a.playing?'pause':'play')}${a.playing?'Pausa':'Seguir'}</button>`}<button id="g-rs">${ic('redo')}Repetir</button>${ph==='place'?`<button id="g-swap">${ic('skip')}Otra</button>`:''}</div><p class="srcnote">${a.kind === 'spotify' ? 'Sonando completa en Spotify' : v.set.audio === 'spotify' ? 'Esta canción va en clip de 30 s (Spotify no respondió)' : 'Clips de 30 s. Para canciones completas, elige Spotify en la sala'}</p>`;
  return '';
}
/* líneas de texto con el resultado de la ronda (teléfono y TV) */
function resultLines(v){
  const cur = v.cur, r = cur.res, L = [], n = pid => pName(v, pid);
  const why = pid => r.why[pid] && r.why[pid].length ? ' ('+r.why[pid].join(', ')+')' : '';
  const shown = new Set();
  const one = (pid, role) => {
    shown.add(pid);
    const got = r.got.includes(pid), ok = r.ok[pid];
    if(r.traded && r.traded[pid]) return L.push(['ok', `${n(pid)} canjeó fichas por la carta${why(pid)}`]);
    if(got) return L.push(['ok', role === 'chal' ? `${n(pid)} desafió bien y se roba la carta${why(pid)}` : r.race ? `${n(pid)} acertó primero y se lleva la carta${why(pid)}` : v.coop ? `${n(pid)} acertó: la carta va a la línea del equipo${why(pid)}` : `${n(pid)} acertó y se queda con la carta${why(pid)}`]);
    if(ok == null) return L.push(['bad', (r.passed && r.passed[pid]) ? `${n(pid)} prefirió no ubicarla${why(pid)}` : `${n(pid)} no alcanzó a ubicarla${why(pid)}`]);
    if(ok && r.miss[pid]) return L.push(['bad', `${n(pid)} la ubicó bien, pero ${r.miss[pid]}${why(pid)}`]);
    if(ok && r.race) return L.push(['bad', r.got[0] ? `${n(pid)} acertó, pero ${n(r.got[0])} fue más rápido${why(pid)}` : `${n(pid)} acertó${why(pid)}`]);
    L.push(['bad', role === 'chal' ? `${n(pid)} desafió y perdió su ficha${why(pid)}` : `${n(pid)} se equivocó${why(pid)}`]);
  };
  cur.placers.forEach(pid => one(pid, 'turn'));
  (cur.chal||[]).forEach(x => one(x.pid, 'chal'));
  Object.keys(r.why).forEach(pid => { if(!shown.has(pid)) L.push(['ok', n(pid) + ' gana' + why(pid).replace(/^ \(\+?/, ' ').replace(/\)$/, '')]); });
  if(v.set.quiz || cur.placers.some(pid => (v.players.find(p=>p.pid===pid)||{}).lvl !== 'orig')) L.push(['info', `Era «${cur.answer.t}» de ${cur.answer.a}`]);
  if(v.coop) L.push([cur.coopLose ? 'bad' : 'info', `Vidas del equipo: ${v.coop.lives}`]);
  return L;
}
/* comentarios con humor para los que se equivocan (cada ronda elige uno; todos los equipos ven el mismo) */
const JOKES = {
  cero: ['Te falta cultura musical', 'Dedícate a otra cosa', '¿Seguro que escuchaste la canción?', 'Ni con Shazam la sacabas', '¿Tienes los audífonos al revés?', 'Apaga y vámonos', 'Tu playlist necesita terapia', 'Esto no es lo tuyo, y está bien', 'Ponte a escuchar música, por favor', 'Ni tu abuela se equivoca tanto'],
  algo: ['Ponte a escuchar más radio', 'Cerca… pero de otra década', 'Le achuntaste a algo, por lo menos', 'Con buena intención no basta', 'Vas mejorando… lento, pero vas', 'Casi, si casi fuera suficiente', 'Ahí no era, compadre', 'Te faltó calle musical'],
  artista: ['Sabes quién canta, pero no cuándo', 'Conoces al artista, no al calendario', 'Buen oído, mala memoria', 'El artista sí, la década ni cerca'],
  tarde: ['¿Te quedaste dormido?', 'El tiempo no perdona', 'Más lento que trámite en el banco', 'Se te fue la micro', 'Pensando todavía, ¿no?'],
  paso: ['Prudencia ante todo', 'Mejor no arriesgar, ¿no?', 'Cobarde, pero sabio', 'Aquí no ha pasado nada', 'Ni fu ni fa']
};
const pickJoke = (kind, seed) => { const L = JOKES[kind]; let h = 0; for(const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return L[h % L.length]; };
/* resumen de la ronda jugador por jugador: qué acertó, qué no y quién se lleva la carta */
function resultRowsHTML(v, tv){
  const cur = v.cur, r = cur.res;
  if(!r.det || v.coop) return '';
  const OUT = {win:['win','card', r.stolen ? 'Se roba la carta' : 'Se lleva la carta'], ok:['slow','clock','Bien, pero más lento'], miss:['slow','check','Bien ubicada, pero no basta'],
    bad:['bad','close','Mal ubicada'], none:['none','clock','No alcanzó'], pass:['none','skip','No la ubicó']};
  const rows = Object.entries(r.det).map(([pid, d]) => ({pid, d, name:pName(v, pid), i:v.players.findIndex(p=>p.pid===pid)}));
  const rank = d => ({win:0, ok:1, miss:2, bad:3, none:4, pass:4})[d.pl] ?? 5;
  rows.sort((a,b) => rank(a.d) - rank(b.d) || (a.d.at||9e15) - (b.d.at||9e15));
  const mk = (lbl, x, near) => x === undefined ? '' : `<span class="mk ${x == null ? 'na' : x === 2 || x === 1 && !near ? 'y' : x === 1 ? 'm' : 'n'}">${x == null ? '<i>—</i>' : x === 0 ? ic('close') : x === 1 && near ? '<i>±2</i>' : ic('check')}${lbl}</span>`;
  const plMk = d => d.pl == null ? '' : mk(d.role === 'chal' ? 'Desafío' : 'Lugar', ['win','ok','miss'].includes(d.pl) ? 1 : d.pl === 'bad' ? 0 : null);
  const out = d => { if(d.pl == null) return `<span class="out none">Solo respondió</span>`; if(d.role === 'chal' && d.pl === 'bad') return `<span class="out bad">${ic('close')}Desafió y perdió una ficha</span>`;
    if(r.traded && r.traded[d.pid]) return `<span class="out win">${ic('card')}Canjeó fichas</span>`;
    const o = OUT[d.pl] || OUT.none; let t = o[2];
    // los que se equivocan se llevan un comentario con humor según qué tan mal les fue
    if(['bad','none','pass'].includes(d.pl)){
      const hits = [d.a === 1, d.t === 1, d.y >= 1].filter(Boolean).length;
      const kind = d.pl === 'none' ? 'tarde' : d.pl === 'pass' ? 'paso' : hits === 0 ? 'cero' : d.a === 1 && hits === 1 ? 'artista' : 'algo';
      return `<span class="out ${o[0]} joke">${esc(pickJoke(kind, v.k + ':' + d.pid))}</span>`;
    }
    if(d.pl === 'miss' && r.miss[d.pid]) t = 'Bien ubicada, pero ' + r.miss[d.pid];
    return `<span class="out ${o[0]}">${ic(o[1])}${esc(t)}</span>`; };
  const gain = pid => r.why[pid] && r.why[pid].length ? `<p class="gain">${esc(r.why[pid].join(' · '))}</p>` : '';
  return `<div class="rrows ${tv?'tv':''}">${rows.map(({pid, d, name, i}) => `<div class="rr ${d.pl==='win'?'win':''}">
    <div class="top">${avHTML(name, i)}<b>${esc(name)}${isMe(v,pid)&&!tv?' (tú)':''}</b>${out(Object.assign({pid}, d))}</div>
    <div class="mks">${plMk(d)}${mk('Artista', d.a)}${mk('Título', d.t)}${mk('Año', d.y, true)}</div>${gain(pid)}</div>`).join('')}
    <div class="info">${ic('music')}<span>Era «${esc(cur.answer.t)}» de ${esc(cur.answer.a)}</span></div></div>`;
}
/* qué líneas mostrar en el revelado */
function revealLines(v){
  const cur = v.cur, s = cur.song, r = cur.res, out = [];
  const lineFor = (p, title) => {
    const tlNow = v.coop ? v.coop.tl : p.tl, prev = r.prevTl[p.pid] || tlNow, got = v.coop ? r.got.length > 0 : r.got.includes(p.pid);
    if(got) return {title, av:v.coop ? '' : avHTML(p.name, v.players.indexOf(p)), tl:tlNow, o:{newId:s.id}};
    const tags = {}, by = cur.turn ? (p.pid === cur.turn ? cur.turnSlot : null) : r.by[p.pid];
    const i = correctSlot(prev, s.y);
    if(by != null && by !== i) tags[by] = {txt:'La puso aquí', cls:'bad'}; tags[i] = {txt:'Iba aquí: '+s.y, cls:'good'};
    return {title, av:v.coop ? '' : avHTML(p.name, v.players.indexOf(p)), tl:prev, o:{tags}};
  };
  if(v.coop){ const tp = v.players.find(p=>p.pid===cur.turn); if(tp) out.push(lineFor(tp, 'Línea del equipo')); return out; }
  if(cur.turn){
    const tp = v.players.find(p=>p.pid===cur.turn), win = r.got[0] ? v.players.find(p=>p.pid===r.got[0]) : null;
    out.push(lineFor(win || tp, (win || tp).name)); return out;
  }
  v.players.filter(p=>p.plays).forEach(p => out.push(lineFor(p, p.name)));
  return out;
}
const fmtPt = n => n == null ? '<span class="z">—</span>' : n > 0 ? `<span class="p">+${n}</span>` : `<span class="n">${n === 0 ? '0' : '−'+Math.abs(n)}</span>`;
function ptsTableHTML(v){
  const r = v.cur.res, rows = v.players.filter(p => p.plays && r.sc[p.pid]).sort((a,b) => r.sc[b.pid].round - r.sc[a.pid].round || r.sc[a.pid].at - r.sc[b.pid].at);
  return `<div class="scoretab"><div class="sr head"><span></span><span>Ubic.</span><span>Artista</span><span>Título</span><span>Año</span><span>Ronda</span><span>Total</span></div>${rows.map((p,i) => { const x = r.sc[p.pid], win = r.got.includes(p.pid);
    return `<div class="sr ${win?'win':''}" style="animation-delay:${.15+i*.12}s"><span class="nm">${avHTML(p.name, v.players.indexOf(p))}<b>${esc(p.name)}${isMe(v,p.pid)?' (tú)':''}</b>${win?`<svg class="i crown" viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg>`:''}</span><span>${fmtPt(x.place)}</span><span>${fmtPt(x.a)}</span><span>${fmtPt(x.t)}</span><span>${fmtPt(x.y)}</span><span class="rd">${x.round>0?'+':''}${x.round}</span><span class="tt">${x.total}</span></div>`; }).join('')}</div>`;
}
function ptsCardLine(v){
  const r = v.cur.res, w = r.got[0];
  return w ? `<div class="res"><div class="ok">${ic('check')}<span>${esc(pName(v,w))} se lleva la carta (+1)${r.tieFast ? ' por responder más rápido en el empate' : ''}</span></div><div class="info">${ic('music')}<span>Era «${esc(v.cur.answer.t)}» de ${esc(v.cur.answer.a)}</span></div></div>`
    : `<div class="res"><div class="bad">${ic('close')}<span>Nadie sumó puntos en esta ronda: la carta queda sin dueño</span></div><div class="info">${ic('music')}<span>Era «${esc(v.cur.answer.t)}» de ${esc(v.cur.answer.a)}</span></div></div>`;
}
function revealPtsHTML(v){
  const cur = v.cur, s = cur.song, r = cur.res, me = v.me || {}, mine = r.sc[me.pid];
  let h = mine ? (r.got.includes(me.pid) ? `<div class="verdict ok">¡La carta es tuya!</div>` : mine.round > 0 ? `<div class="verdict ok">+${mine.round}</div>` : mine.round < 0 ? `<div class="verdict bad">${mine.round}</div>` : `<div class="verdict meh">0 puntos</div>`) : '';
  h += `<div class="reveal"><div class="art" ${s.art?`style="background-image:url('${esc(s.art)}')"`:''}>${s.art?'':ic('music')}</div><div><div class="y" data-odo="${s.y}">${s.y}</div><div class="t">${esc(s.t)}</div><div class="a">${esc(s.a)}</div></div></div>`;
  h += ptsCardLine(v) + ptsTableHTML(v);
  const p = v.players.find(x=>isMe(v,x.pid));
  if(p && mine){ const prev = r.prevTl[p.pid] || p.tl, got = r.got.includes(p.pid), tags = {};
    if(got) h += `<div class="sec"><h3>Tu línea</h3>${tlHTML(p.tl, {newId:s.id})}</div>`;
    else { const i = correctSlot(prev, s.y), by = r.by[p.pid]; if(by != null && by !== i) tags[by] = {txt:'La pusiste aquí', cls:'bad'}; tags[i] = {txt:'Iba aquí: '+s.y, cls:'good'}; h += `<div class="sec"><h3>Tu línea</h3>${tlHTML(prev, {tags})}</div>`; } }
  if(v.isHost) h += hostBarHTML(v);
  else h += `<p class="mut small" style="text-align:center">El anfitrión pasa a la siguiente canción.</p>`;
  return h;
}
function revealHTML(v){
  if(v.set.mode === 'puntos') return revealPtsHTML(v);
  const cur = v.cur, s = cur.song, r = cur.res, me = v.me || {};
  let verdict = '';
  if(v.coop){ verdict = r.got.length ? `<div class="verdict ok">¡Bien, equipo!</div>` : `<div class="verdict bad">¡Nooo!</div>`; }
  else if(me.plays){ const tried = r.ok[me.pid] != null, got = r.got.includes(me.pid);
    verdict = got ? `<div class="verdict ok">${r.stolen ? '¡Robada!' : cur.flash ? '¡El más rápido!' : '¡Bien ahí!'}</div>` : tried ? `<div class="verdict bad">${r.ok[me.pid] && r.miss[me.pid] ? '¡Casi!' : r.ok[me.pid] && r.race ? '¡Te ganaron!' : '¡Nooo!'}</div>` : ''; }
  let h = verdict + `<div class="reveal"><div class="art" ${s.art?`style="background-image:url('${esc(s.art)}')"`:''}>${s.art?'':ic('music')}</div><div><div class="y" data-odo="${s.y}">${s.y}</div><div class="t">${esc(s.t)}</div><div class="a">${esc(s.a)}</div></div></div>`;
  const rows = resultRowsHTML(v);
  h += rows || `<div class="res">${resultLines(v).map(([c,t])=>`<div class="${c}">${ic(c==='ok'?'check':c==='bad'?'close':'music')}<span>${esc(t)}</span></div>`).join('')}</div>`;
  if(cur.over && !v.coop) h += `<div class="panel"><h3>${esc(cur.winners.map(pid=>pName(v,pid)).join(' y '))} llegó a la meta</h3></div>`;
  if(cur.coopWin) h += `<div class="panel"><h3>¡El equipo llegó a la meta!</h3></div>`;
  if(cur.coopLose) h += `<div class="panel"><h3>Se acabaron las vidas del equipo</h3></div>`;
  // mi línea si jugué la ronda; si no, la relevante
  let lines = revealLines(v);
  if(!v.coop && !cur.turn){ const mineL = lines.find(L => L.title === (v.me && v.me.name)); if(mineL) lines = [mineL]; else lines = lines.slice(0, 1); }
  lines.forEach(L => { h += `<div class="sec"><h3>${L.title === (me.name) && !v.coop ? 'Tu línea' : esc(L.title === 'Línea del equipo' ? L.title : 'Línea de '+L.title)}</h3>${tlHTML(L.tl, L.o)}</div>`; });
  h += boardHTML(v);
  if(v.isHost) h += hostBarHTML(v);
  else h += `<p class="mut small" style="text-align:center">El anfitrión pasa a la siguiente canción.</p>`;
  return h;
}
function ptsBoard(v, cls){
  return `<div class="board ${cls||''}">${v.players.filter(p=>p.plays).sort((a,b)=>b.pts-a.pts||b.cards-a.cards).map((p,i) => `<div class="bp ${p.online?'':'off'}"><span class="c" style="width:22px">${i+1}</span>${avHTML(p.name, v.players.indexOf(p))}<span class="n">${esc(p.name)}${isMe(v,p.pid)?' (tú)':''}</span><span class="cards">${p.cards} ${p.cards===1?'carta':'cartas'}</span><span class="c">${p.pts}<small> pts</small></span></div>`).join('')}</div>`;
}
function boardHTML(v){
  if(v.set.mode === 'puntos') return `<div class="sec"><h3>Marcador</h3>${ptsBoard(v)}</div>`;
  if(v.coop) return `<div class="sec"><h3>Equipo</h3><div class="board"><div class="bp"><div style="flex:1"><div class="row" style="gap:8px"><span class="n">Línea del equipo</span>${livesHTML(v.coop.lives)}<span class="c" style="flex:0 0 auto">${v.coop.tl.length}/${v.set.goal}</span></div><div class="bar"><i style="width:${Math.min(100,v.coop.tl.length/v.set.goal*100)}%"></i></div></div></div></div></div>`;
  const goal = v.set.goal, turn = v.cur && v.cur.turn;
  return `<div class="sec"><h3>Marcador</h3>${legendHTML(v)}<div class="board">${v.players.filter(p=>p.plays).sort((a,b)=>b.tl.length-a.tl.length).map(p => `<div class="bp ${p.pid===turn?'turn':''} ${p.online?'':'off'}">${avHTML(p.name, v.players.indexOf(p))}<div style="flex:1;min-width:0"><div class="row" style="gap:8px"><span class="n">${esc(p.name)}${isMe(v,p.pid)?' (tú)':''}${lvlTag(p)}</span>${cardsTag(p.tl.length, goal)}${tokShort(p.tokens)}</div><div class="bar"><i style="width:${Math.min(100,p.tl.length/goal*100)}%"></i></div></div></div>`).join('')}</div></div>`;
}
function endHTML(v){
  let h;
  if(v.set.mode === 'puntos'){
    const r = v.rank || [], w = r[0];
    h = `<div class="panel podium"><svg class="i crown" viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg><p class="mut">Gana</p><div class="w">${esc(w ? w.name : '—')}</div><p class="mut">${w ? `${w.pts} puntos y ${w.cards} ${w.cards===1?'carta':'cartas'}` : ''}</p></div>`;
    h += `<div class="board">${r.map((p,i)=>`<div class="bp"><span class="c" style="width:24px">${i+1}</span>${avHTML(p.name, v.players.findIndex(x=>x.pid===p.pid))}<span class="n">${esc(p.name)}</span><span class="cards">${p.cards} ${p.cards===1?'carta':'cartas'}</span><span class="c">${p.pts}<small> pts</small></span></div>`).join('')}</div>`;
    const mine = v.players.find(p=>isMe(v,p.pid));
    if(mine && mine.tl.length) h += `<div class="sec"><h3>Tu línea de tiempo</h3>${tlHTML(mine.tl)}</div>`;
  } else if(v.coopEnd){
    h = `<div class="panel podium"><svg class="i crown" viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg><div class="w">${v.coopEnd.win ? '¡Lo lograron!' : 'Se acabaron las vidas'}</div><p class="mut">${v.coopEnd.n} cartas en la línea del equipo</p></div>`;
    h += `<div class="sec"><h3>Línea del equipo</h3>${tlHTML(v.coop.tl)}</div>`;
  } else {
    const r = v.rank || [], w = r[0];
    h = `<div class="panel podium"><svg class="i crown" viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg><p class="mut">Gana</p><div class="w">${esc(w ? w.name : '—')}</div><p class="mut">${w ? `${w.n} cartas en la línea` : ''}</p></div>`;
    h += `<div class="board">${r.map((p,i)=>`<div class="bp"><span class="c" style="width:24px">${i+1}</span>${avHTML(p.name, v.players.findIndex(x=>x.pid===p.pid))}<span class="n">${esc(p.name)}</span>${cardsTag(p.n, 0, true)}</div>`).join('')}</div>`;
    const mine = v.players.find(p=>isMe(v,p.pid));
    if(mine && mine.tl.length) h += `<div class="sec"><h3>Tu línea de tiempo</h3>${tlHTML(mine.tl)}</div>`;
  }
  if(v.isHost) h += `<div class="sticky"><button class="main" id="g-again">${ic('redo')}Otra partida con la misma sala</button></div>`;
  else h += `<p class="mut small" style="text-align:center">El anfitrión puede empezar otra partida.</p>`;
  return h;
}
function bindGame(v){
  const on = (id, f) => { const e = $(id); if(e) e.onclick = f; };
  on('#g-exit', () => { if(H){ if(confirmExit()) hostClose(); } else leaveC(); });
  document.querySelectorAll('[data-slot]').forEach(e => e.onclick = () => { UI.sel = +e.dataset.slot; if(v.phase === 'place') send({t:'sel', slot:UI.sel}); render(v); vibrate(15); SFX.init(); SFX.tick(); });
  on('#g-unsel', () => { UI.sel = null; send({t:'sel', slot:-1}); v.cur.tent = null; render(v); });
  on('#g-yclear', () => { UI.ans.y = null; send({t:'sel', y:-1}); render(v); });
  on('#g-place', () => { const sel = UI.sel ?? (v.cur && v.cur.tent); if(sel == null && v.set.mode !== 'puntos' && !confirm('¿Confirmar sin ubicar la canción? Así no puedes ganar la carta.')) return; const my = Object.assign({}, v.cur.my, UI.ans);
    send({t:'place', slot:sel, a:my.a, ti:my.t, y:my.y, bet:my.bet}); });
  on('#g-chal', () => { if(UI.sel == null) return; send({t:'chal', slot:UI.sel}); UI.sel = null; });
  on('#g-pass', () => send({t:'pass'}));
  on('#g-skip', () => send({t:'skip'}));
  on('#g-hint', () => send({t:'hint'}));
  on('#g-trade', () => { if(confirm('¿Canjear 3 '+(v.coop?'vidas':'fichas')+' por esta carta?')) send({t:'trade'}); });
  on('#g-more', () => send({t:'more'}));
  document.querySelectorAll('[data-qa]').forEach(e => e.onclick = () => { const [k, i0] = e.dataset.qa.split(':'); const cur = Object.assign({}, v.cur.my, UI.ans)[k];
    const i = v.set.mode === 'puntos' && cur === +i0 ? null : +i0; UI.ans[k] = i; send(k === 'a' ? {t:'sel', a:i ?? -1} : {t:'sel', ti:i ?? -1}); render(v); vibrate(10); });
  document.querySelectorAll('[data-bet]').forEach(e => e.onclick = () => { UI.ans.bet = +e.dataset.bet; send({t:'sel', bet:+e.dataset.bet}); render(v); });
  const yr = $('#yrange'), yo = $('#yout');
  const setY = y => { y = Math.max(1950, Math.min(2026, y)); UI.ans.y = y; if(yo) yo.textContent = y; if(yr) yr.value = y; };
  if(yr){ yr.oninput = () => setY(+yr.value); yr.onchange = () => send({t:'sel', y:UI.ans.y}); }
  document.querySelectorAll('[data-ystep]').forEach(b => b.onclick = () => { setY((UI.ans.y ?? (v.cur.my && v.cur.my.y) ?? 1990) + +b.dataset.ystep); send({t:'sel', y:UI.ans.y}); });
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
  const th = $('#g-theme'); if(th) th.onchange = () => hAct(HOST, {t:'theme', th:th.value});
  document.querySelectorAll('[data-lvl]').forEach(b => b.onclick = () => hAct(HOST, {t:'lvl', pid:b.dataset.lvl}));
  on('#g-share', () => { const url = location.origin + location.pathname + '?sala=' + H.code;
    if(navigator.share) navigator.share({title:'Rebobina', text:'Únete a mi sala de Rebobina con el código '+H.code, url}).catch(()=>{});
    else { navigator.clipboard && navigator.clipboard.writeText(url); toast('Enlace copiado'); } });
  on('#g-devs', loadDevices);
  const dev = $('#g-dev'); if(dev) dev.onchange = () => { H.set.dev = dev.value || null; H.set.devName = dev.selectedOptions[0].textContent; LS.set('set', H.set); };
  document.querySelectorAll('[data-set] button').forEach(b => b.onclick = () => { H.set[b.parentNode.dataset.set] = b.dataset.v; if(H.set.mode === 'coop' && !(H.set.tokens >= 1)) H.set.tokens = 3; if(H.set.audio==='spotify' && !H.devs && SP.tok) loadDevices(); LS.set('set', H.set); push(); });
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
  const cols = ['#d9371e','#d2ab55','#f2e8d6','#1d1712','#e6d6bb','#a8240f','#f4ebdc'];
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
  h += `<div class="panel"><p>Rebobina versión <b>${VERSION}</b>. Banco de ${BANK.length} canciones.</p><p class="mut small">Para buscar una versión nueva, desliza esta pantalla hacia abajo o toca el botón.</p><button class="ghost" id="st-upd">${ic('redo')}Buscar actualización</button></div>`;
  $('#settings').innerHTML = h; show('settings');
  const on = (id,f)=>{ const e=$(id); if(e) e.onclick=f; };
  on('#st-upd', checkUpdate);
  on('#st-in', () => { LS.set('spcid', $('#st-cid').value.trim()); SP.login(); });
  on('#st-out', () => { SP.logout(); openSettings(); });
  on('#st-clear', () => { if(confirm('¿Borrar el historial de canciones escuchadas?')){ seen = {}; LS.set('seen', seen); toast('Historial borrado'); openSettings(); } });
}

/* ====================== ACTUALIZACIÓN (deslizar hacia abajo en Ajustes) ====================== */
const vNum = v => String(v).split('.').map(n => +n||0).reduce((a,n) => a*1000 + n, 0);
let updating = false;
async function checkUpdate(){
  if(updating) return; updating = true;
  const ind = $('#ptr'); if(ind){ ind.classList.add('busy'); ind.querySelector('span').textContent = 'Buscando actualización…'; }
  try{
    const txt = await (await fetch('app.js?v=' + Date.now(), {cache:'no-store'})).text();
    const m = txt.match(/const VERSION = '([\d.]+)'/), nv = m ? m[1] : null;
    if(nv && vNum(nv) > vNum(VERSION)){
      toast('Instalando la versión ' + nv + '…', 4000);
      try{ const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if(reg) await reg.update(); }catch(e){}
      try{ for(const k of await caches.keys()) await caches.delete(k); }catch(e){}
      setTimeout(() => location.reload(), 700);
      return;
    }
    toast(nv ? 'Ya tienes la última versión (' + VERSION + ')' : 'No pude revisar: ¿hay internet?');
  }catch(e){ toast('No pude revisar: ¿hay internet?'); }
  finally{ updating = false; if(ind){ ind.classList.remove('busy'); ind.style.height = '0px'; } }
}
(function pullToRefresh(){
  let y0 = null, dy = 0;
  const scr = () => $('#s-settings');
  const ind = document.createElement('div'); ind.id = 'ptr'; ind.innerHTML = `${ic('redo')}<span>Desliza para buscar actualización</span>`;
  document.addEventListener('DOMContentLoaded', () => {}, {once:true});
  const attach = () => { const s = scr(); if(s && !s.querySelector('#ptr')) s.insertBefore(ind, s.firstChild); };
  attach();
  addEventListener('touchstart', e => { if(!scr().classList.contains('on') || scrollY > 0 || updating) return; y0 = e.touches[0].clientY; dy = 0; ind.style.transition = 'none'; }, {passive:true});
  addEventListener('touchmove', e => { if(y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); const h = Math.min(90, dy*.5);
    ind.style.height = h + 'px'; ind.classList.toggle('ready', h >= 64); ind.querySelector('span').textContent = h >= 64 ? 'Suelta para buscar actualización' : 'Desliza para buscar actualización';
    ind.querySelector('svg').style.transform = `rotate(${h*4}deg)`; }, {passive:true});
  addEventListener('touchend', () => { if(y0 == null) return; y0 = null; ind.style.transition = '';
    if(Math.min(90, dy*.5) >= 64){ ind.style.height = '56px'; checkUpdate(); } else ind.style.height = '0px'; });
})();

/* ====================== arranque ====================== */
(function init(){
  $('#b-create').innerHTML = ic('plus')+'Crear sala';
  $('#b-join').innerHTML = ic('join')+'Unirme a una sala';
  $('#b-decks').innerHTML = ic('decks')+'Mazos';
  $('#b-settings').innerHTML = ic('gear')+'Ajustes';
  $('#b-help').innerHTML = ic('help')+'Ayuda';
  $('#ver').textContent = 'Versión '+VERSION+'. '+BANK.length+' canciones';
  setTimeout(prepMix, 0);
  const ent = $('#l-enter'); ent.onclick = runIntro; ent.onkeydown = e => { if(e.key === 'Enter' || e.key === ' ') runIntro(); };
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
  else if(q.get('app')){ const sp = $('#splash'); sp.classList.add('on'); show('home');
    setTimeout(()=>{ sp.classList.add('out'); setTimeout(()=>sp.classList.remove('on','out'), 460); }, 1300); }
  else show('landing');
  SP.handleRedirect().then(was => { if(was) openSettings(); });
  if('serviceWorker' in navigator && !TEST_BC && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(()=>{});
})();

/* ====================== landing ====================== */
/* ====================== ENTRADA E INTRO ====================== */
const ttHTML = (play, w, art) => `<div class="tdeck ${play?'play':''}" ${w?`style="--w:${w}"`:''}><img class="body" src="assets/turntable.webp" alt=""><div class="rec"><div class="lbl" ${art?`style="background-image:url('${esc(art)}')"`:''}></div></div><img class="arm" src="assets/arm.webp" alt=""></div>`;
/* sonido de la intro: aguja que cae, crujido del vinilo y un groove suave, todo sintetizado (no pesa nada) */
const IS = {
  nodes:[], master:null,
  noise(ctx, secs){ const b = ctx.createBuffer(1, ctx.sampleRate*secs, ctx.sampleRate), d = b.getChannelData(0); for(let i=0;i<d.length;i++) d[i] = Math.random()*2-1; return b; },
  start(){
    SFX.init(); const c = SFX.ctx; if(!c) return; this.stop();
    const m = this.master = c.createGain(); m.gain.value = .9; m.connect(c.destination);
    const t0 = c.currentTime;
    // crujido: chasquidos dispersos + siseo
    const cr = c.createBufferSource(), cb = c.createBuffer(1, c.sampleRate*8, c.sampleRate), cd = cb.getChannelData(0);
    for(let i=0;i<cd.length;i++){ cd[i] = (Math.random()*2-1)*.012 + (Math.random() < .0009 ? (Math.random()*2-1)*.7 : 0); }
    cr.buffer = cb; const bp = c.createBiquadFilter(); bp.type = 'highpass'; bp.frequency.value = 1200; const cg = c.createGain(); cg.gain.value = .5;
    cr.connect(bp); bp.connect(cg); cg.connect(m); cr.start(t0 + 2.95); this.nodes.push(cr);
    // la aguja que toca el disco
    const th = c.createBufferSource(); th.buffer = this.noise(c, .2); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; const tg = c.createGain();
    tg.gain.setValueAtTime(0, t0 + 2.9); tg.gain.linearRampToValueAtTime(.9, t0 + 2.91); tg.gain.exponentialRampToValueAtTime(.001, t0 + 3.1);
    th.connect(lp); lp.connect(tg); tg.connect(m); th.start(t0 + 2.9); this.nodes.push(th);
    // groove: bombo, contratiempo y acordes cálidos (La menor 7, Fa maj7) a 96 bpm
    const beat = 60/96, start = t0 + 3.15;
    for(let i=0;i<10;i++){ const t = start + i*beat;
      const k = c.createOscillator(), kg = c.createGain(); k.frequency.setValueAtTime(110, t); k.frequency.exponentialRampToValueAtTime(42, t+.18);
      kg.gain.setValueAtTime(.55, t); kg.gain.exponentialRampToValueAtTime(.001, t+.3); k.connect(kg); kg.connect(m); k.start(t); k.stop(t+.32); this.nodes.push(k);
      const h = c.createBufferSource(); h.buffer = this.noise(c, .05); const hf = c.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = 7000; const hg = c.createGain();
      hg.gain.setValueAtTime(.08, t+beat/2); hg.gain.exponentialRampToValueAtTime(.001, t+beat/2+.05); h.connect(hf); hf.connect(hg); hg.connect(m); h.start(t+beat/2); this.nodes.push(h); }
    [[220,261.6,329.6,392],[174.6,220,261.6,329.6]].forEach((ch, j) => { const t = start + j*beat*4;
      ch.forEach(f => { const o = c.createOscillator(), g = c.createGain(), f2 = c.createBiquadFilter(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = (Math.random()-.5)*8;
        f2.type = 'lowpass'; f2.frequency.value = 1400; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.045, t+.25); g.gain.linearRampToValueAtTime(.03, t+beat*3.5); g.gain.linearRampToValueAtTime(0, t+beat*4.2);
        o.connect(f2); f2.connect(g); g.connect(m); o.start(t); o.stop(t+beat*4.3); this.nodes.push(o); }); });
  },
  stop(){ const c = SFX.ctx; if(this.master && c){ const m = this.master; m.gain.cancelScheduledValues(c.currentTime); m.gain.setValueAtTime(m.gain.value, c.currentTime); m.gain.linearRampToValueAtTime(0, c.currentTime + .4); setTimeout(() => { try{ m.disconnect(); }catch(e){} }, 500); }
    this.master = null; this.nodes.forEach(n => { try{ n.stop(SFX.ctx.currentTime + .45); }catch(e){} }); this.nodes = []; }
};
let introOn = false;
/* Remix de la intro con canciones reales: un éxito por época, cortados como DJ con frenazo de cinta.
   Usa los clips oficiales de 30 s (los mismos del juego) y cambia en cada apertura. */
const MIX_SLOTS = [
  [['Bee Gees',"Stayin' Alive"], ['ABBA','Dancing Queen'], ['Earth, Wind & Fire','September'], ['Chic','Le Freak'], ['Village People','Y.M.C.A.']],
  [['Michael Jackson','Billie Jean'], ['a-ha','Take On Me'], ['Cyndi Lauper','Girls Just Want to Have Fun'], ['Wham!','Wake Me Up Before You Go-Go'], ['Eurythmics','Sweet Dreams (Are Made of This)']],
  [['Daddy Yankee','Gasolina'], ['Ricky Martin',"Livin' la Vida Loca"], ['Shakira',"Hips Don't Lie"], ['Los del Río','Macarena'], ['Enrique Iglesias','Bailando']],
  [['Mark Ronson','Uptown Funk'], ['The Weeknd','Blinding Lights'], ['Luis Fonsi','Despacito'], ['Pharrell Williams','Happy'], ['Dua Lipa',"Don't Start Now"]]
];
const MIX_AT = [0, 2.2, 4.4, 6.45, 9.0];   // cortes, en sintonía con el video (el logotipo aparece a los 6,45 s)
const MIX_FROM = 1.4;                       // saltar el fundido de entrada del clip
let mixTimers = [], mixT0 = 0;
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
// cuatro reproductores fijos: el toque de entrada los desbloquea todos (iPhone exige tocar para que suene)
const MIX = MIX_SLOTS.map(() => { const e = new Audio(); e.preload = 'auto'; e.preservesPitch = false; e.webkitPreservesPitch = false; e.mozPreservesPitch = false; return e; });
const MIXOK = MIX_SLOTS.map(() => false);
function prepMix(){
  MIX_SLOTS.forEach(async (slot, i) => {
    for(const [a, t] of shuffle(slot.slice())){
      const song = BANK.find(x => norm(x.t) === norm(t) && norm(firstArtist(x.a)).includes(norm(a).split(' ')[0])) || {id:'mix:'+a+t, a, t};
      const c = await findClip(song).catch(() => null);
      if(c && c.url){ const el = MIX[i]; el.src = c.url + '#t=' + MIX_FROM; el.load(); MIXOK[i] = true;
        // llegó tarde, con la intro ya andando: si todavía es su turno, que entre igual
        const e = (performance.now() - mixT0) / 1000;
        if(introOn && mixT0 && e > MIX_AT[i] && e < MIX_AT[i+1] - .6){ el.play().catch(()=>{}); }
        return; }
    }
  });
}
// se llama dentro del toque: la primera canción parte YA, sin silenciar, y las otras quedan desbloqueadas
function mixStart(){
  MIX.forEach((el, i) => {
    try{
      if(!MIXOK[i] && !el.getAttribute('src')) el.src = SILENT;
      el.muted = false; el.volume = 1; el.playbackRate = 1;
      const p = el.play(); if(p && p.catch) p.catch(() => {});
      if(i > 0 || !MIXOK[0]) el.pause();
    }catch(e){}
  });
  mixGo();
}
function mixGo(){
  const t0 = mixT0 = performance.now();
  const at = (sec, fn) => mixTimers.push(setTimeout(fn, Math.max(0, sec*1000 - (performance.now() - t0))));
  MIX.forEach((el, i) => {
    const on = MIX_AT[i], off = MIX_AT[i+1];
    if(i > 0) at(on, () => { if(!MIXOK[i]) return; try{ el.currentTime = MIX_FROM; el.playbackRate = 1; el.play().catch(()=>{}); }catch(e){} });
    for(let k = 1; k <= 5; k++) at(off - .32 + k*.06, () => { if(!MIXOK[i]) return; const nx = MIXOK.slice(i+1).some(Boolean); if(nx || i === MIX.length-1) try{ el.playbackRate = Math.max(.5, 1 - k*.1); }catch(e){} });
    at(off, () => { if(!MIXOK[i]) return; const nx = MIXOK.slice(i+1).some(Boolean); if(nx || i === MIX.length-1) el.pause(); });
  });
}
function mixStop(){ mixTimers.forEach(clearTimeout); mixTimers = []; MIX.forEach(el => { try{ el.pause(); }catch(e){} }); }
const anim = (el, kf, o) => el.animate(kf, Object.assign({fill:'both', easing:'cubic-bezier(.22,.8,.24,1)'}, o));
async function hasIntroVideo(){ try{ const r = await fetch('assets/intro.mp4', {method:'HEAD', cache:'no-store'}); return r.ok && /video/.test(r.headers.get('content-type')||'video'); }catch(e){ return false; } }
async function runIntro(){
  if(introOn) return; introOn = true;
  try{ if(navigator.audioSession) navigator.audioSession.type = 'playback'; }catch(e){}  // iPhone: que suene aunque esté en silencio
  mixStart();
  SFX.init(); AU.unlock(); keepAwake(true);
  const box = $('#intro'), st = $('#in-stage'); st.innerHTML = ''; box.classList.add('on');
  let done = false;
  const finish = () => { if(done) return; done = true; mixStop(); const vl = $('#in-veil'); vl.style.opacity = 1;
    setTimeout(() => { box.classList.remove('on'); vl.style.opacity = 0; st.innerHTML = ''; introOn = false; show('home'); keepAwake(false); }, 460); };
  $('#in-skip').onclick = finish;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){ finish(); return; }
  const T0 = performance.now();
  if(innerWidth <= innerHeight && await hasIntroVideo()){
    const v = document.createElement('video'); v.src = 'assets/intro.mp4'; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; st.appendChild(v);
    // la intro dura lo que dura el video: el logotipo aparece sobre el final y se cierra al terminar
    let logo = false; const showLogo = () => { if(logo) return; logo = true; logoIn(st); };
    v.ontimeupdate = () => { if(v.duration && v.currentTime > v.duration - 2.6) showLogo(); };
    v.onended = () => { showLogo(); setTimeout(finish, 350); };
    setTimeout(() => { showLogo(); setTimeout(finish, 900); }, 11000);
    v.play().catch(() => { v.remove(); codeIntro(st, () => outro(st, finish, T0)); });
    return;
  }
  codeIntro(st, () => outro(st, finish, T0));
}
/* intro dibujada con las fotos: el vinilo sale de la funda, cae en el tocadiscos y baja la aguja */
function codeIntro(st, next){
  const W = innerWidth, Hh = innerHeight, land = W > Hh;
  const sl = document.createElement('div'); sl.className = 'sleeve'; st.appendChild(sl);
  // posición del disco dentro de la foto de la funda (941x1672, centro 460,850, radio 318)
  const iw = 941, ih = 1672, sc = land ? Math.min(W/iw, Hh/ih) : Math.max(W/iw, Hh/ih), ox = (W - iw*sc)/2, oy = (Hh - ih*sc)/2;
  const r0 = 318*sc*1.02, x0 = ox + 460*sc, y0 = oy + 850*sc;
  const tt = document.createElement('div'); tt.innerHTML = ttHTML(false, ''); const tte = tt.firstChild; st.appendChild(tte);
  const rec = tte.querySelector('.rec'); rec.style.opacity = 0;
  const lift = document.createElement('div'); lift.className = 'lift'; lift.innerHTML = '<div class="lbl"></div>';
  Object.assign(lift.style, {width:2*r0+'px', height:2*r0+'px', left:(x0-r0)+'px', top:(y0-r0)+'px'}); st.appendChild(lift);
  const trR = rec.getBoundingClientRect(), tx = trR.left + trR.width/2, ty = trR.top + trR.height/2, s1 = trR.width/(2*r0);
  anim(tte, [{transform:'translate(-50%,-50%) translateY(110vh)'}, {transform:'translate(-50%,-50%) translateY(110vh)', offset:.36}, {transform:'translate(-50%,-50%)'}], {duration:1700});
  anim(sl, [{opacity:1, transform:'none'}, {opacity:1, offset:.3}, {opacity:0, transform:'translateY(30vh) scale(1.08)'}], {duration:1400});
  anim(lift, [
    {transform:'translate(0,0) rotate(0deg) scale(1)', filter:'drop-shadow(0 4px 6px rgba(0,0,0,.4))'},
    {transform:`translate(0,${-r0*.9}px) rotate(-40deg) scale(1.06)`, filter:'drop-shadow(0 30px 30px rgba(0,0,0,.55))', offset:.38},
    {transform:`translate(${tx-x0}px,${ty-y0}px) rotate(-200deg) scale(${s1*1.04})`, filter:'drop-shadow(0 16px 18px rgba(0,0,0,.5))', offset:.85},
    {transform:`translate(${tx-x0}px,${ty-y0}px) rotate(-260deg) scale(${s1})`, filter:'drop-shadow(0 2px 3px rgba(0,0,0,.5))'}], {duration:2300});
  setTimeout(() => { rec.style.opacity = 1; lift.remove(); tte.classList.add('play'); }, 2300);
  setTimeout(next, 3050);
}
/* cierre (también encima del video): cartas que se despliegan en abanico y el logotipo */
function logoIn(st, delay=0){
  const lg = document.createElement('div'); lg.className = 'logo'; lg.innerHTML = '<div class="wordmark">Rebobina<span class="dot">.</span></div><p>La línea del tiempo de la música</p>'; st.appendChild(lg);
  anim(lg, [{opacity:0, transform:'translateY(18px)', filter:'blur(6px)'}, {opacity:1, transform:'none', filter:'blur(0)'}], {duration:900, delay});
}
// en la intro dibujada (TV/PC) el logotipo cae en el golpe final del remix (6,45 s) y termina con la música (9 s)
function outro(st, finish, T0 = performance.now()){
  const el = () => performance.now() - T0;
  const fan = document.createElement('div'); fan.className = 'fan'; st.appendChild(fan);
  const picks = [1969, 1984, 1999, 2011, 2024].map(y => BANK.filter(s => s.y === y)[0] || shuffle(BANK)[0]);
  picks.forEach((s, i) => { const d = document.createElement('div'); d.innerHTML = cardHTML(s); const card = d.firstChild; fan.appendChild(card);
    const a = (i-2)*11, w = Math.min(innerWidth*.56, 330);
    anim(card, [{transform:`translate(-50%,60vh) rotate(${a*2}deg)`, opacity:0}, {transform:`translate(calc(-50% + ${(i-2)*w*.2}px), ${Math.abs(i-2)*10}px) rotate(${a}deg)`, opacity:1}],
      {duration:900, delay:i*110, easing:'cubic-bezier(.2,.9,.25,1.05)'}); });
  logoIn(st, Math.max(0, 6300 - el()));
  setTimeout(finish, Math.max(2600, 9000 - el()));
}
function dealHome(){
  const el = $('#mini-tl'); if(!el) return;
  const a = shuffle(BANK.filter(s=>s.y < 1990)).slice(0,1)[0], b = shuffle(BANK.filter(s=>s.y > 2000)).slice(0,1)[0];
  el.innerHTML = cardHTML(a, '', '--r:-1.6deg;--d:.1s') + MYSTERY.replace('Ubícala aquí','¿Antes o después?').replace('class="card mystery"', 'class="card mystery" style="--r:1.2deg;--d:.25s"') + cardHTML(b, '', '--r:-.8deg;--d:.4s');
}
