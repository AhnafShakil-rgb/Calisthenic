const express=require('express'),helmet=require('helmet'),rateLimit=require('express-rate-limit'),crypto=require('crypto');
const {initializeApp,cert}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth'),{getFirestore}=require('firebase-admin/firestore');
const MISSIONS=require('./public/missions.js');
initializeApp({credential:cert({projectId:process.env.SA_FIREBASE_PROJECT_ID,clientEmail:process.env.SA_FIREBASE_CLIENT_EMAIL,privateKey:(process.env.SA_FIREBASE_PRIVATE_KEY||'').replace(/\\n/g,'\n')})});
const db=getFirestore(),app=express(),sessions=new Map();
app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:false,crossOriginOpenerPolicy:{policy:'same-origin-allow-popups'},referrerPolicy:{policy:'strict-origin-when-cross-origin'}}));
app.use(express.json({limit:'10kb'}));
app.use('/api',rateLimit({windowMs:60000,limit:60}));
app.get('/config.js',(q,r)=>r.type('js').send('window.CFG='+JSON.stringify({firebase:JSON.parse(process.env.FIREBASE_WEB_CONFIG||'{}'),ads:process.env.ADSENSE_CLIENT||'',email:process.env.CONTACT_EMAIL||''})));
app.get('/ads.txt',(q,r)=>{const c=process.env.ADSENSE_CLIENT;c?r.type('text').send(`google.com, ${c.replace('ca-','')}, DIRECT, f08c47fec0942fa0`):r.sendStatus(404)});
app.use(express.static('public',{extensions:['html']}));
const auth=async(q,r,n)=>{try{q.user=await getAuth().verifyIdToken((q.headers.authorization||'').slice(7),true);n()}catch{r.status(401).json({error:'Please sign in again.'})}};
const h=f=>(q,r)=>f(q,r).catch(e=>{console.error(e);r.status(500).json({error:'Server error. Try again.'})});
// Adds one finished session to the user's history, personal records and lifetime totals.
const record=(d,mode,value,unit)=>{
 if(!(value>0))return;
 d.history=[...(d.history||[]),{t:Date.now(),mode,value,unit}].slice(-300);
 d.records={...d.records,[mode]:Math.max(d.records?.[mode]||0,value)};
 const x=d.totals||{sessions:0,reps:0,secs:0};
 d.totals={sessions:x.sessions+1,reps:x.reps+(unit==='reps'?value:0),secs:x.secs+(unit==='sec'?value:0)};
};
const blank=()=>({best:0,points:0,done:[]});
app.get('/api/leaderboard/:type',h(async(q,r)=>{const f=q.params.type==='points'?'points':'best';
 const s=await db.collection('users').orderBy(f,'desc').limit(50).get();
 r.json(s.docs.map(d=>({name:d.data().name,score:d.data()[f]})).filter(x=>x.score>0))}));
app.get('/api/me',auth,h(async(q,r)=>{const d=(await db.doc('users/'+q.user.uid).get()).data();if(!d)return r.json(blank());
 const rank={};
 for(const f of ['best','points'])if(d[f]>0)rank[f]=(await db.collection('users').where(f,'>',d[f]).count().get()).data().count+1;
 r.json({...d,rank})}));
app.delete('/api/me',auth,h(async(q,r)=>{const mine=await db.collection('duels').where('players','array-contains',q.user.uid).get();
 for(const x of mine.docs){const d=x.data(),u=q.user.uid;delete d.names[u];delete d.scores[u];await x.ref.set({...d,players:d.players.filter(p=>p!==u)})}
 await db.doc('users/'+q.user.uid).delete();await getAuth().deleteUser(q.user.uid);r.json({ok:true})}));
const WEEK=7*864e5,uname=u=>String(u.name||'Athlete').replace(/[<>]/g,'').slice(0,24);
app.post('/api/duels',auth,h(async(q,r)=>{const {mode}=q.body;
 if(mode!=='minute'&&!MISSIONS.some(x=>x.id===mode))return r.status(400).json({error:'Unknown challenge.'});
 const ref=await db.collection('duels').add({mode,players:[q.user.uid],names:{[q.user.uid]:uname(q.user)},scores:{},created:Date.now()});r.json({id:ref.id})}));
app.post('/api/duels/:id/join',auth,h(async(q,r)=>{const ref=db.collection('duels').doc(q.params.id),uid=q.user.uid;
 const error=await db.runTransaction(async tx=>{const d=(await tx.get(ref)).data();
  if(!d||Date.now()-d.created>WEEK)return 'This challenge has expired.';
  if(d.players.includes(uid))return;
  if(d.players.length>=10)return 'This challenge is full.';
  tx.update(ref,{players:[...d.players,uid],['names.'+uid]:uname(q.user)})});
 error?r.status(400).json({error}):r.json({ok:true})}));
app.get('/api/duels',auth,h(async(q,r)=>{const s=await db.collection('duels').where('players','array-contains',q.user.uid).get();
 r.json(s.docs.map(x=>({id:x.id,...x.data()})).sort((a,b)=>b.created-a.created).slice(0,20).map(d=>({id:d.id,mode:d.mode,open:Date.now()-d.created<WEEK,
  played:q.user.uid in d.scores,rows:d.players.map(u=>({name:d.names[u],score:d.scores[u]??null}))})))}));
app.post('/api/start',auth,h(async(q,r)=>{const {mode,duel}=q.body,m=MISSIONS.find(x=>x.id===mode);
 if(mode!=='minute'&&!m)return r.status(400).json({error:'Unknown challenge.'});
 if(duel){const ref=db.collection('duels').doc(String(duel)),uid=q.user.uid;
  const ok=await db.runTransaction(async tx=>{const d=(await tx.get(ref)).data();if(!d||d.mode!==mode||!d.players.includes(uid)||uid in d.scores||Date.now()-d.created>WEEK)return false;tx.update(ref,{['scores.'+uid]:0});return true});
  if(!ok)return r.status(400).json({error:'You cannot play this challenge.'})}
 else if(m){const d=(await db.doc('users/'+q.user.uid).get()).data();if((d?.points||0)<m.unlock)return r.status(403).json({error:'Still locked.'})}
 const id=crypto.randomUUID();sessions.set(q.user.uid,{id,mode,duel,t:Date.now()});r.json({id})}));
app.post('/api/submit',auth,h(async(q,r)=>{const {id,reps,held}=q.body,uid=q.user.uid,s=sessions.get(uid);
 const bad=()=>r.status(400).json({error:'Result rejected.'});
 if(!s||s.id!==id)return bad();sessions.delete(uid);
 const ms=Date.now()-s.t,m=MISSIONS.find(x=>x.id===s.mode);
 if(!Array.isArray(reps)||reps.length>200||ms>15*60000)return bad();
 if(!reps.every((t,i)=>Number.isFinite(t)&&t>=0&&t<=ms+2000&&(!i||t-reps[i-1]>=450)))return bad();
 if((!m||s.duel)&&(ms<58000||ms>100000||reps.some(t=>t>61000)))return bad();
 if(s.duel){const score=m?.unit==='sec'?Math.floor(Math.min(Math.max(Number(held)||0,0),60)):reps.length;
  await db.collection('duels').doc(s.duel).update({['scores.'+uid]:score});
  const ref=db.doc('users/'+uid);
  await db.runTransaction(async tx=>{const d=(await tx.get(ref)).data()||blank();d.name=uname(q.user);record(d,s.mode,score,m?.unit==='sec'?'sec':'reps');tx.set(ref,d)});
  return r.json({score})}
 if(m){const v=m.unit==='sec'?Number(held):reps.length;
  if(!(v>=m.target)||(m.unit==='sec'&&ms<m.target*1000))return r.status(400).json({error:'Target not reached.'})}
 const ref=db.doc('users/'+uid),name=uname(q.user);
 const out=await db.runTransaction(async tx=>{const d=(await tx.get(ref)).data()||blank();let earned=0;d.name=name;
  record(d,s.mode,m?.unit==='sec'?Math.floor(Math.min(Number(held),ms/1000)):reps.length,m?.unit==='sec'?'sec':'reps');
  if(!m)d.best=Math.max(d.best,reps.length);else if(!d.done.includes(m.id)){d.done.push(m.id);earned=m.points;d.points+=earned}
  tx.set(ref,d);return {earned,best:d.best}});
 r.json(out)}));
app.listen(process.env.PORT||3000,()=>console.log('Running'));
