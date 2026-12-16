const zlib=require('zlib'),http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {WebSocketServer}=require('ws');
const DB=path.join(__dirname,'data.json'),PUB=path.join(__dirname,'public');
let U={};const T={},socks={};
const pool=process.env.DATABASE_URL?new (require('pg').Pool)({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false},max:3}):null;
if(pool)pool.on('error',e=>console.error('db',e.message));else{try{U=JSON.parse(fs.readFileSync(DB))}catch(e){}}
const strip=()=>JSON.stringify(U,(k,v)=>k==='loc'?undefined:v);let st=null;
const flush=()=>pool.query('insert into kv(id,data) values(1,$1) on conflict (id) do update set data=excluded.data',[strip()]);
const save=()=>{if(!pool)return fs.writeFile(DB,strip(),()=>{});clearTimeout(st);st=setTimeout(()=>flush().catch(e=>console.error('save failed',e.message)),1500)};
const H=t=>crypto.createHash('sha256').update(String(t)).digest('hex');
const RL={},lastNote={};const limited=(ip,k,max)=>{const n=Date.now(),a=(RL[k+ip]=(RL[k+ip]||[]).filter(t=>n-t<3600000));if(a.length>=max)return true;a.push(n);return false};
const SMS=!!process.env.SMS_API_KEY||!!process.env.SMS_DEBUG,OTP={};
const otpOk=(p,c)=>{const o=OTP[p];if(!o||Date.now()>o.exp||++o.n>5||o.h!==H(p+String(c).trim()))return false;delete OTP[p];return true};
async function sendOtp(p){const code=String(crypto.randomInt(100000,1000000));OTP[p]={h:H(p+code),exp:Date.now()+300000,n:0};
 if(process.env.SMS_DEBUG){console.log('OTP for',p,code);return true}
 try{const r=await fetch('https://api.semaphore.co/api/v4/messages',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({apikey:process.env.SMS_API_KEY,number:p,message:'Tracker code: '+code+'. It expires in 5 minutes. Never share it with anyone.'})});return r.ok}catch(e){return false}}
let GR={},gt=null;
const rc=()=>crypto.randomBytes(5).toString('hex');
const inGroup=p=>Object.values(GR).some(g=>g.members[p]==='joined');
const byInv=c=>{c=String(c||'');if(c.length<6)return null;for(const p in U)if(U[p].inv===c)return p;return null};
const gByCode=c=>{c=String(c||'');if(c.length<6)return null;return Object.values(GR).find(g=>g.code===c)||null};
const clearIfIdle=p=>{const u=U[p];if(u&&!u.sharing&&!inGroup(p))u.loc=null};
const flushG=()=>pool.query('insert into kv(id,data) values(3,$1) on conflict (id) do update set data=excluded.data',[JSON.stringify(GR)]);
const saveG=()=>{if(!pool)return fs.writeFile(path.join(__dirname,'groups.json'),JSON.stringify(GR),()=>{});clearTimeout(gt);gt=setTimeout(()=>flushG().catch(e=>console.error('save groups failed',e.message)),1500)};
function groupsFor(p){const out=[];for(const id in GR){const g=GR[id],st=g.members[p];if(!st)continue;const joined=st==='joined',ms=[];
  if(joined)for(const q in g.members){const u=U[q];if(!u)continue;const s2=g.members[q],e={phone:q,name:u.name,pic:u.pic||'',status:s2};if(s2==='joined'&&u.loc&&Date.now()-u.loc.ts<900000){e.loc=u.loc;e.sharing=true}ms.push(e)}
  out.push({id,name:g.name,owner:g.owner,ownerName:(U[g.owner]||{}).name||'',status:st,members:ms,meet:joined&&g.meet&&Date.now()-g.meet.ts<86400000?g.meet:null,code:joined&&g.owner===p?(g.code=g.code||rc()):undefined,count:Object.values(g.members).filter(x=>x==='joined').length})}return out}
function pushG(g){for(const q in g.members)push(q)}
function leaveGroup(g,p){delete g.members[p];if(g.owner===p){const nx=Object.keys(g.members).find(q=>g.members[q]==='joined');if(nx)g.owner=nx;else delete GR[g.id]}clearIfIdle(p);saveG();push(p);for(const q in g.members)push(q)}
function gnote(g,me,p,kind,label){for(const q in g.members)if(q!==p&&g.members[q]==='joined'){(socks[q]||[]).forEach(w=>w.readyState===1&&w.send(JSON.stringify({t:'note',kind,from:me.name,phone:p,ts:Date.now(),g:g.name,label})));pushTo(q,{title:g.name,body:kind==='gmeet'?me.name+' set a meet-up point “'+label+'” for '+g.name:me.name+' cancelled the meet-up point for '+g.name,kind,tag:'gm-'+g.id})}}
function ginv(g,me,p,list){list.forEach(q=>{(socks[q]||[]).forEach(w=>w.readyState===1&&w.send(JSON.stringify({t:'note',kind:'ginv',from:me.name,phone:p,ts:Date.now(),g:g.name})));pushTo(q,{title:'Group invite',body:me.name+' invited you to “'+g.name+'”',kind:'ginv',tag:'g-'+g.id})})}
const mt=o=>o.meet&&Date.now()-o.meet.ts<43200000?o.meet:null;
const norm=p=>{let d=String(p).replace(/\D/g,'');if(d.startsWith('63'))d='0'+d.slice(2);else if(d.length===10&&d[0]==='9')d='0'+d;return /^09\d{9}$/.test(d)?d:null};
function view(p){const me=U[p],f=[];for(const q in me.links){const o=U[q];if(!o)continue;const e={phone:q,name:o.name,status:me.links[q]};if(e.status==='accepted'){e.meet=mt(o);e.about=o.about||'';e.pic=o.pic||'';const hid=o.hide&&o.hide[p];e.sharing=o.sharing&&!hid;e.hid=!!(me.hide&&me.hide[q]);if(e.sharing&&o.loc)e.loc=o.loc}f.push(e)}return{t:'state',groups:groupsFor(p),me:{phone:p,name:me.name,about:me.about||'',pic:me.pic||'',inv:(me.inv=me.inv||rc()),until:me.until||0,meet:mt(me),sharing:me.sharing},friends:f}}
const push=p=>(socks[p]||[]).forEach(w=>w.readyState===1&&w.send(JSON.stringify(view(p))));
const pushWith=p=>{push(p);for(const q in U[p].links)push(q);const co=new Set();for(const id in GR){const g=GR[id];if(g.members[p])for(const q in g.members)co.add(q)}co.forEach(q=>{if(q!==p&&!U[p].links[q])push(q)})};
const NKS={sos:'sent an SOS and needs help',safe:'is safe',omw:'is on the way',sosx:'cancelled the SOS. They are okay'};let webpush=null,VAPID=null;
function pushTo(x,payload){const u=U[x];if(!webpush||!u||!u.subs)return;u.subs.forEach(s=>webpush.sendNotification(s,JSON.stringify(payload),{TTL:3600,urgency:'high'}).catch(e=>{if(e.statusCode===404||e.statusCode===410){u.subs=u.subs.filter(y=>y.endpoint!==s.endpoint);save()}}))}
async function loadVapid(){let v=process.env.VAPID_PUBLIC&&process.env.VAPID_PRIVATE?{pub:process.env.VAPID_PUBLIC,priv:process.env.VAPID_PRIVATE}:null;
 if(!v&&pool){const r=await pool.query('select data from kv where id=2');if(r.rows[0])v=r.rows[0].data}
 if(!v&&!pool){try{v=JSON.parse(fs.readFileSync(path.join(__dirname,'vapid.json')))}catch(e){}}
 webpush=require('web-push');if(!v){const k=webpush.generateVAPIDKeys();v={pub:k.publicKey,priv:k.privateKey};if(pool)await pool.query('insert into kv(id,data) values(2,$1) on conflict (id) do nothing',[JSON.stringify(v)]);else fs.writeFileSync(path.join(__dirname,'vapid.json'),JSON.stringify(v))}
 webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:tracker@example.com',v.pub,v.priv);VAPID=v}
const GZ={};const mime={'.txt':'text/plain','.png':'image/png','.html':'text/html','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.css':'text/css'};
const readBody=(req,cb)=>{let b='';req.on('data',c=>{b+=c;if(b.length>2000)req.destroy()});req.on('end',()=>{try{cb(JSON.parse(b))}catch(e){cb(null)}})};
const srv=http.createServer((req,res)=>{
 const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',')[0].trim();
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('Permissions-Policy','geolocation=(self)');
 if(req.url==='/healthz'){res.writeHead(200);return res.end('ok')}
 if(req.url==='/api/push-key'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({key:VAPID?VAPID.pub:null}))}
 if(req.url.startsWith('/api/inv?')||req.url.startsWith('/api/ginv?')){const u2=new URL(req.url,'http://x'),c=u2.searchParams.get('c');res.writeHead(200,{'Content-Type':'application/json'});if(req.url.startsWith('/api/inv?')){const o=byInv(c);return res.end(JSON.stringify(o?{name:U[o].name}:{}))}const g=gByCode(c);return res.end(JSON.stringify(g?{name:g.name,owner:(U[g.owner]||{}).name||''}:{}))}
 if(req.url==='/api/config'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({sms:SMS,sat:process.env.ARCGIS_API_KEY||null}))}
 if(req.method==='POST'&&req.url==='/api/otp'){return readBody(req,async d=>{res.setHeader('Content-Type','application/json');const p=d&&norm(d.phone||'');
  if(!SMS||!p||limited(ip,'o',6)||limited(p,'op',3)){res.writeHead(429);return res.end(JSON.stringify({error:'Could not send a code. Check the number or try again later.'}))}
  const ok=await sendOtp(p);res.writeHead(ok?200:502);res.end(JSON.stringify(ok?{ok:true}:{error:'The SMS could not be sent. Try again later.'}))})}
 if(req.method==='POST'&&req.url==='/api/loc'){return readBody(req,d=>{const p=d&&T[H(String(d.token))],u=p&&U[p];res.writeHead(u?204:401);res.end();
  if(u&&u.sharing&&Math.abs(d.lat)<=90&&Math.abs(d.lng)<=180){u.loc={lat:+d.lat,lng:+d.lng,ts:Date.now()};pushWith(p)}})}
 if(req.method==='POST'&&req.url==='/api/login'){return readBody(req,d=>{res.setHeader('Content-Type','application/json');
  if(!d||limited(ip,'l',15)){res.writeHead(429);return res.end(JSON.stringify({error:'Too many tries. Please wait a while and try again.'}))}
  const p=norm(d.phone||''),u=p&&U[p];if(!u||!u.rh||H(String(d.code||'').replace(/[^A-Za-z0-9]/g,'').toUpperCase())!==u.rh){res.writeHead(401);return res.end(JSON.stringify({error:'Wrong number or recovery code.'}))}
  delete T[u.th];const token=crypto.randomBytes(24).toString('hex');u.th=H(token);T[u.th]=p;save();res.writeHead(200);res.end(JSON.stringify({token}))})}
 if(req.method==='POST'&&req.url==='/api/register'){let b='';req.on('data',c=>{b+=c;if(b.length>2000)req.destroy()});
  req.on('end',()=>{res.setHeader('Content-Type','application/json');try{const d=JSON.parse(b),p=norm(d.phone),n=String(d.name||'').trim().slice(0,30);
   if(limited(ip,'r',8)){res.writeHead(429);return res.end(JSON.stringify({error:'Too many sign-ups from this network. Please try again in an hour.'}))}
   if(!p||!n){res.writeHead(400);return res.end(JSON.stringify({error:'Enter your name and a valid PH mobile number (09XXXXXXXXX).'}))}
   if(U[p]){res.writeHead(409);return res.end(JSON.stringify({error:'That number is already registered on another device.'}))}
   if(SMS&&!otpOk(p,d.otp||'')){res.writeHead(400);return res.end(JSON.stringify({error:'Wrong or expired SMS code. Request a new one.'}))}
   const token=crypto.randomBytes(24).toString('hex'),raw=crypto.randomBytes(5).toString('hex').toUpperCase();U[p]={name:n,th:H(token),rh:H(raw),sharing:false,loc:null,links:{}};T[U[p].th]=p;save();res.writeHead(200);res.end(JSON.stringify({token,code:raw.slice(0,5)+'-'+raw.slice(5)}))}
   catch(e){res.writeHead(400);res.end('{}')}});return}
 if(req.method==='GET'&&req.url.startsWith('/api/check')){const t=new URL(req.url,'http://x').searchParams.get('token');res.writeHead(T[H(t)]?200:401,{'Content-Type':'application/json'});return res.end('{}')}
 let f=req.url.split('?')[0];if(f==='/')f='/index.html';const fp=path.join(PUB,path.normalize(f));
 if(!fp.startsWith(PUB)){res.writeHead(403);return res.end()}
 fs.readFile(fp,(e,d)=>{if(e){res.writeHead(404);return res.end('Not found')}const ext=path.extname(fp),h={'Content-Type':mime[ext]||'application/octet-stream'};if(f.startsWith('/lib/'))h['Cache-Control']='public, max-age=604800';
  if(/\bgzip\b/.test(req.headers['accept-encoding']||'')&&['.js','.css','.html','.json','.svg'].includes(ext)&&d.length>1024){const key=fp+d.length;const z=GZ[key]||(GZ[key]=zlib.gzipSync(d));h['Content-Encoding']='gzip';h.Vary='Accept-Encoding';res.writeHead(200,h);return res.end(z)}
  res.writeHead(200,h);res.end(d)})});
const wss=new WebSocketServer({server:srv});
wss.on('connection',(ws,req)=>{let p=T[H(new URL(req.url,'http://x').searchParams.get('token'))];if(!p)return ws.close(4001);
 (socks[p]=socks[p]||new Set()).add(ws);ws._dead=false;ws._n=0;ws.on('pong',()=>ws._dead=false);const er=m=>ws.send(JSON.stringify({t:'err',msg:m}));ws.on('close',()=>socks[p]&&socks[p].delete(ws));push(p);
 ws.on('message',m=>{if(++ws._n>40)return;let d;try{d=JSON.parse(m)}catch(e){return}const me=U[p],q=norm(d.phone||'');
  if(d.t==='request'&&q&&q!==p){const o=U[q];if(!o)return ws.send(JSON.stringify({t:'err',msg:'No one with that number has joined Tracker yet. Ask them to join first.'}));
   if((o.blocked&&o.blocked[p])||(me.blocked&&me.blocked[q]))return ws.send(JSON.stringify({t:'err',msg:'You can’t send a request to this number.'}));
   if(me.links[q]==='accepted'||me.links[q]==='outgoing')return;
   if(me.links[q]==='incoming')me.links[q]=o.links[p]='accepted';else{me.links[q]='outgoing';o.links[p]='incoming';pushTo(q,{title:'Friend request',body:me.name+' wants to connect on Tracker',kind:'freq',tag:'fr-'+p})}}
  else if(d.t==='accept'&&me.links[q]==='incoming')me.links[q]=U[q].links[p]='accepted';
  else if((d.t==='decline'||d.t==='remove')&&me.links[q]){delete me.links[q];if(U[q])delete U[q].links[p]}
  else if(d.t==='profile'){me.name=String(d.name||'').trim().slice(0,30)||me.name;me.about=String(d.about||'').slice(0,120);if(typeof d.pic==='string'&&(d.pic===''||(d.pic.length<40000&&/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(d.pic))))me.pic=d.pic}
  else if(d.t==='phone'){if(!q)return ws.send(JSON.stringify({t:'err',msg:'Enter a valid PH mobile number (09XXXXXXXXX).'}));if(q===p)return;if(U[q])return ws.send(JSON.stringify({t:'err',msg:'That number is already registered.'}));if(SMS&&!otpOk(q,d.otp||''))return ws.send(JSON.stringify({t:'err',msg:'Wrong or expired SMS code for the new number.'}));
   U[q]=me;delete U[p];T[me.th]=q;for(const x in me.links){if(U[x]){U[x].links[q]=U[x].links[p];delete U[x].links[p]}}
   for(const id in GR){const g=GR[id];if(g.members[p]){g.members[q]=g.members[p];delete g.members[p]}if(g.owner===p)g.owner=q}saveG();const set=socks[p];delete socks[p];socks[q]=new Set([ws]);set&&set.forEach(w=>w!==ws&&w.close(4002));p=q}
  else if(d.t==='block'&&q&&U[q]){me.blocked=me.blocked||{};me.blocked[q]=1;delete me.links[q];delete U[q].links[p];push(q)}
  else if(d.t==='hide'&&me.links[q]==='accepted'){me.hide=me.hide||{};if(d.on)me.hide[q]=1;else delete me.hide[q]}
  else if(d.t==='note'&&['sos','safe','omw','sosx'].includes(d.kind)){const lk=p+d.kind;if(Date.now()-(lastNote[lk]||0)<(d.kind==='sos'||d.kind==='sosx'?800:3000))return;lastNote[lk]=Date.now();
   const loc=Number.isFinite(d.lat)&&Number.isFinite(d.lng)&&Math.abs(d.lat)<=90&&Math.abs(d.lng)<=180?{lat:d.lat,lng:d.lng}:null;
   for(const x in me.links)if(me.links[x]==='accepted'){if(d.kind==='sos'||d.kind==='sosx'||!(socks[x]&&socks[x].size))pushTo(x,{title:d.kind==='sos'?'SOS from '+me.name:d.kind==='sosx'?'SOS cancelled':'Tracker',body:me.name+' '+NKS[d.kind],kind:d.kind,tag:(d.kind==='sosx'?'sos':d.kind)+'-'+p});(socks[x]||[]).forEach(w=>w.readyState===1&&w.send(JSON.stringify({t:'note',kind:d.kind,from:me.name,phone:p,ts:Date.now(),loc})))};return}
  else if(d.t==='delete'){for(const id of Object.keys(GR)){if(GR[id].members[p])leaveGroup(GR[id],p)}const set=socks[p],ks=Object.keys(me.links);for(const x of ks)if(U[x])delete U[x].links[p];delete T[me.th];delete U[p];delete socks[p];save();
   set&&set.forEach(w=>{w.send(JSON.stringify({t:'deleted'}));w.close(4003)});ks.forEach(push);return}
  else if(d.t==='meet'){if(d.on){if(!(Math.abs(d.lat)<=90&&Math.abs(d.lng)<=180))return;me.meet={lat:+d.lat,lng:+d.lng,label:String(d.label||'Meet-up point').slice(0,40),ts:Date.now()}}else{const m0=me.meet;delete me.meet;if(m0)for(const x in me.links)if(me.links[x]==='accepted'){(socks[x]||[]).forEach(w=>w.readyState===1&&w.send(JSON.stringify({t:'note',kind:'meetx',from:me.name,phone:p,ts:Date.now(),label:m0.label})));pushTo(x,{title:'Meet-up cancelled',body:me.name+' cancelled the meet-up point '+m0.label,kind:'meetx',tag:'meet-'+p})}}}
  else if(d.t==='sub'&&d.sub&&typeof d.sub.endpoint==='string'&&d.sub.endpoint.startsWith('https://')&&d.sub.keys){me.subs=(me.subs||[]).filter(s=>s.endpoint!==d.sub.endpoint);me.subs.push({endpoint:d.sub.endpoint,keys:{p256dh:String(d.sub.keys.p256dh),auth:String(d.sub.keys.auth)}});if(me.subs.length>5)me.subs.shift()}
  else if(d.t==='invite'){const o2=byInv(d.code);if(!o2||o2===p)return er('That invite link is not valid anymore.');const o=U[o2];if((o.blocked&&o.blocked[p])||(me.blocked&&me.blocked[o2]))return er('You can’t connect with this person.');
   if(me.links[o2]!=='accepted'){me.links[o2]=o.links[p]='accepted';(socks[o2]||[]).forEach(w=>w.readyState===1&&w.send(JSON.stringify({t:'note',kind:'fnew',from:me.name,phone:p,ts:Date.now()})));pushTo(o2,{title:'New friend',body:me.name+' joined using your invite link',kind:'fnew',tag:'fn-'+p});save();push(o2)}}
  else if(d.t==='invnew'){me.inv=rc()}
  else if(d.t==='gcode'){const g=gByCode(d.code);if(!g)return er('That group link is not valid anymore.');if(g.members[p])return pushG(g);if(Object.keys(g.members).length>=30)return er('This group is full.');g.members[p]='invited';saveG();pushG(g);return}
  else if(d.t==='gcreate'){const nm=String(d.name||'').trim().slice(0,30);if(!nm)return er('Give the group a name.');if(Object.values(GR).filter(g=>g.owner===p).length>=10)return er('You can own up to 10 groups.');
   const g={id:crypto.randomBytes(4).toString('hex'),code:rc(),name:nm,owner:p,members:{[p]:'joined'},meet:null},inv=[];(Array.isArray(d.members)?d.members:[]).slice(0,30).forEach(x=>{const q2=norm(x);if(q2&&q2!==p&&me.links[q2]==='accepted'&&!g.members[q2]){g.members[q2]='invited';inv.push(q2)}});
   GR[g.id]=g;saveG();ginv(g,me,p,inv);pushG(g);return}
  else if(d.t==='gadd'){const g=GR[d.id];if(!g||g.owner!==p)return;const add=[];(Array.isArray(d.members)?d.members:[]).slice(0,30).forEach(x=>{const q2=norm(x);if(q2&&!g.members[q2]&&me.links[q2]==='accepted'&&Object.keys(g.members).length<30){g.members[q2]='invited';add.push(q2)}});ginv(g,me,p,add);saveG();pushG(g);return}
  else if(d.t==='gjoin'){const g=GR[d.id];if(!g||g.members[p]!=='invited')return;g.members[p]='joined';saveG();pushG(g);return}
  else if(d.t==='gnew'){const g=GR[d.id];if(!g||g.owner!==p)return;g.code=rc();saveG();pushG(g);return}
  else if(d.t==='gleave'){const g=GR[d.id];if(!g||!g.members[p])return;leaveGroup(g,p);return}
  else if(d.t==='gdel'){const g=GR[d.id];if(!g||g.owner!==p)return;delete GR[d.id];saveG();for(const q in g.members)push(q);return}
  else if(d.t==='gmeet'){const g=GR[d.id];if(!g||g.owner!==p)return;if(d.on){if(!(Math.abs(d.lat)<=90&&Math.abs(d.lng)<=180))return;g.meet={lat:+d.lat,lng:+d.lng,label:String(d.label||'Meet-up point').slice(0,40),ts:Date.now()};gnote(g,me,p,'gmeet',g.meet.label)}else if(g.meet){gnote(g,me,p,'gmeetx',g.meet.label);g.meet=null}saveG();pushG(g);return}
  else if(d.t==='ghide'){const g=GR[d.id];if(!g||!g.members[p])return;me.gHide=me.gHide||{};if(d.on)me.gHide[d.id]=1;else delete me.gHide[d.id];save();pushG(g);return}
  else if(d.t==='share'){me.sharing=!!d.on;me.until=(d.on&&+d.mins>0)?Date.now()+Math.min(+d.mins,1440)*60000:0;if(!me.sharing)clearIfIdle(p)}
  else if(d.t==='loc'&&(me.sharing||inGroup(p))&&Math.abs(d.lat)<=90&&Math.abs(d.lng)<=180)me.loc={lat:+d.lat,lng:+d.lng,ts:Date.now()};
  else return;
  if(d.t!=='loc')save();pushWith(p)})});
setInterval(()=>{let ch=false;for(const p in U){const u=U[p];if(u.sharing&&u.until&&Date.now()>u.until){u.sharing=false;u.loc=null;u.until=0;ch=true;pushWith(p)}}if(ch)save()},20000);
setInterval(()=>wss.clients.forEach(w=>{w._n=0;if(w._dead)return w.terminate();w._dead=true;w.ping()}),30000);
async function init(){if(pool){await pool.query('create table if not exists kv(id int primary key,data jsonb not null)');const r=await pool.query('select data from kv where id=1');if(r.rows[0])U=r.rows[0].data;console.log('Database connected. Users:',Object.keys(U).length)}
 try{if(pool){const r3=await pool.query('select data from kv where id=3');if(r3.rows[0])GR=r3.rows[0].data}else GR=JSON.parse(fs.readFileSync(path.join(__dirname,'groups.json')))}catch(e){}
 try{await loadVapid()}catch(e){console.error('Push disabled:',e.message)}
 for(const p in U){if(U[p].token){U[p].th=H(U[p].token);delete U[p].token}T[U[p].th]=p}srv.listen(process.env.PORT||3000,()=>console.log('Tracker running on port '+(process.env.PORT||3000)))}
process.on('SIGTERM',()=>{if(pool){clearTimeout(st);clearTimeout(gt);Promise.all([flush(),flushG()]).catch(()=>{}).finally(()=>process.exit(0))}else process.exit(0)});
init().catch(e=>{console.error('Startup failed:',e.message);process.exit(1)});
