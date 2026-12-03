const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {WebSocketServer}=require('ws');
const DB=path.join(__dirname,'data.json'),PUB=path.join(__dirname,'public');
let U={};const T={},socks={};
const pool=process.env.DATABASE_URL?new (require('pg').Pool)({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false},max:3}):null;
if(pool)pool.on('error',e=>console.error('db',e.message));else{try{U=JSON.parse(fs.readFileSync(DB))}catch(e){}}
const strip=()=>JSON.stringify(U,(k,v)=>k==='loc'?undefined:v);let st=null;
const flush=()=>pool.query('insert into kv(id,data) values(1,$1) on conflict (id) do update set data=excluded.data',[strip()]);
const save=()=>{if(!pool)return fs.writeFile(DB,strip(),()=>{});clearTimeout(st);st=setTimeout(()=>flush().catch(e=>console.error('save failed',e.message)),1500)};
const norm=p=>{let d=String(p).replace(/\D/g,'');if(d.startsWith('63'))d='0'+d.slice(2);else if(d.length===10&&d[0]==='9')d='0'+d;return /^09\d{9}$/.test(d)?d:null};
function view(p){const me=U[p],f=[];for(const q in me.links){const o=U[q];if(!o)continue;const e={phone:q,name:o.name,status:me.links[q]};if(e.status==='accepted'){e.about=o.about||'';e.pic=o.pic||'';e.sharing=o.sharing;if(o.sharing&&o.loc)e.loc=o.loc}f.push(e)}return{t:'state',me:{phone:p,name:me.name,about:me.about||'',pic:me.pic||'',sharing:me.sharing},friends:f}}
const push=p=>(socks[p]||[]).forEach(w=>w.readyState===1&&w.send(JSON.stringify(view(p))));
const pushWith=p=>{push(p);for(const q in U[p].links)push(q)};
const mime={'.html':'text/html','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.css':'text/css'};
const srv=http.createServer((req,res)=>{
 if(req.method==='POST'&&req.url==='/api/register'){let b='';req.on('data',c=>{b+=c;if(b.length>2000)req.destroy()});
  req.on('end',()=>{res.setHeader('Content-Type','application/json');try{const d=JSON.parse(b),p=norm(d.phone),n=String(d.name||'').trim().slice(0,30);
   if(!p||!n){res.writeHead(400);return res.end(JSON.stringify({error:'Enter your name and a valid PH mobile number (09XXXXXXXXX).'}))}
   if(U[p]){res.writeHead(409);return res.end(JSON.stringify({error:'That number is already registered on another device.'}))}
   const token=crypto.randomBytes(24).toString('hex');U[p]={name:n,token,sharing:false,loc:null,links:{}};T[token]=p;save();res.writeHead(200);res.end(JSON.stringify({token}))}
   catch(e){res.writeHead(400);res.end('{}')}});return}
 if(req.method==='GET'&&req.url.startsWith('/api/check')){const t=new URL(req.url,'http://x').searchParams.get('token');res.writeHead(T[t]?200:401,{'Content-Type':'application/json'});return res.end('{}')}
 let f=req.url.split('?')[0];if(f==='/')f='/index.html';const fp=path.join(PUB,path.normalize(f));
 if(!fp.startsWith(PUB)){res.writeHead(403);return res.end()}
 fs.readFile(fp,(e,d)=>{if(e){res.writeHead(404);return res.end('Not found')}res.writeHead(200,{'Content-Type':mime[path.extname(fp)]||'application/octet-stream'});res.end(d)})});
const wss=new WebSocketServer({server:srv});
wss.on('connection',(ws,req)=>{let p=T[new URL(req.url,'http://x').searchParams.get('token')];if(!p)return ws.close(4001);
 (socks[p]=socks[p]||new Set()).add(ws);ws.on('close',()=>socks[p]&&socks[p].delete(ws));push(p);
 ws.on('message',m=>{let d;try{d=JSON.parse(m)}catch(e){return}const me=U[p],q=norm(d.phone||'');
  if(d.t==='request'&&q&&q!==p){const o=U[q];if(!o)return ws.send(JSON.stringify({t:'err',msg:'No one with that number has joined Tracker yet. Ask them to join first.'}));
   if(me.links[q]==='accepted'||me.links[q]==='outgoing')return;
   if(me.links[q]==='incoming')me.links[q]=o.links[p]='accepted';else{me.links[q]='outgoing';o.links[p]='incoming'}}
  else if(d.t==='accept'&&me.links[q]==='incoming')me.links[q]=U[q].links[p]='accepted';
  else if((d.t==='decline'||d.t==='remove')&&me.links[q]){delete me.links[q];if(U[q])delete U[q].links[p]}
  else if(d.t==='profile'){me.name=String(d.name||'').trim().slice(0,30)||me.name;me.about=String(d.about||'').slice(0,120);if(typeof d.pic==='string'&&(d.pic===''||(d.pic.length<40000&&/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(d.pic))))me.pic=d.pic}
  else if(d.t==='phone'){if(!q)return ws.send(JSON.stringify({t:'err',msg:'Enter a valid PH mobile number (09XXXXXXXXX).'}));if(q===p)return;if(U[q])return ws.send(JSON.stringify({t:'err',msg:'That number is already registered.'}));
   U[q]=me;delete U[p];T[me.token]=q;for(const x in me.links){if(U[x]){U[x].links[q]=U[x].links[p];delete U[x].links[p]}}
   const set=socks[p];delete socks[p];socks[q]=new Set([ws]);set&&set.forEach(w=>w!==ws&&w.close(4002));p=q}
  else if(d.t==='share'){me.sharing=!!d.on;if(!me.sharing)me.loc=null}
  else if(d.t==='loc'&&me.sharing&&Math.abs(d.lat)<=90&&Math.abs(d.lng)<=180)me.loc={lat:+d.lat,lng:+d.lng,ts:Date.now()};
  else return;
  if(d.t!=='loc')save();pushWith(p)})});
async function init(){if(pool){await pool.query('create table if not exists kv(id int primary key,data jsonb not null)');const r=await pool.query('select data from kv where id=1');if(r.rows[0])U=r.rows[0].data;console.log('Database connected. Users:',Object.keys(U).length)}
 for(const p in U)T[U[p].token]=p;srv.listen(process.env.PORT||3000,()=>console.log('Tracker running on port '+(process.env.PORT||3000)))}
process.on('SIGTERM',()=>{if(pool){clearTimeout(st);flush().catch(()=>{}).finally(()=>process.exit(0))}else process.exit(0)});
init().catch(e=>{console.error('Startup failed:',e.message);process.exit(1)});
