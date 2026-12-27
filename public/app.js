const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const CFG=window.CFG||{},MOVES=window.MISSIONS,FIG=window.FIG;
const FB='https://www.gstatic.com/firebasejs/11.0.2/';
const VISION='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL='https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

let A=null,auth=null,user=null,me={best:0,points:0,done:[]},board='best';
let detector=null,run=null,pendingDuel=new URLSearchParams(location.search).get('duel');

function el(tag,props={},...kids){const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n}
function fig(id,frame){const s=el('span');s.innerHTML=FIG(id,frame);return s.firstChild}
const moveName=id=>id==='minute'?'1-minute push-up test':MOVES.find(m=>m.id===id)?.name||id;

async function api(path,method='GET',body){
 const headers={};
 if(user)headers.Authorization='Bearer '+await user.getIdToken();
 if(body)headers['Content-Type']='application/json';
 const r=await fetch('/api'+path,{method,headers,body:body&&JSON.stringify(body)});
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(data.error||(r.status===429?'Too many requests. Wait a minute.':'Request failed.'));
 return data;
}

/* ---------- screens ---------- */
function show(view){
 $$('main>section').forEach(s=>s.hidden=s.id!==view);
 $$('nav button').forEach(b=>b.classList.toggle('on',b.dataset.v===view));
 if(view==='board')loadBoard();
 if(view==='duels')loadDuels();
 if(view==='profile')loadMe();
 window.scrollTo?.(0,0);
}

function renderHome(){
 $('#hero').replaceChildren(fig('pushup',0),fig('pushup',1));
 $('#moves').replaceChildren(...MOVES.map(m=>{const f=fig(m.id,0);const b=el('button',{title:m.name,onclick:()=>show('missions')},f);b.setAttribute('aria-label',m.name);b.style.padding='4px';return b}));
 $('#stats').textContent=user?`Best: ${me.best} reps · ${me.points} mission points`:'Sign in to save your score.';
}

function renderMissions(){
 $('#list').replaceChildren(...MOVES.map(m=>{
  const locked=me.points<m.unlock,done=me.done.includes(m.id),unit=m.unit==='sec'?'seconds':'reps';
  const info=el('div',{},el('b',{textContent:m.name}),
   el('small',{textContent:`${m.target} ${unit} · ${m.points} points${locked?` · unlocks at ${m.unlock} points`:''}`}),
   el('small',{textContent:m.tip}));
  const b=el('button',{textContent:done?'Done ✓':locked?'Locked':'Start',disabled:locked,onclick:()=>start(m.id)});
  return el('div',{className:'row'},fig(m.id,0),info,b);
 }));
}

async function loadMe(){
 let next={best:0,points:0,done:[]},failed='';
 if(user)try{next={...next,...await api('/me')}}catch(e){console.error(e);failed=e.message}
 me=next;
 renderHome();renderMissions();renderProfile(failed);
}

/* ---------- profile and analytics ---------- */
const dayKey=t=>{const d=new Date(t);return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()};
const daysAgo=(n,now)=>{const d=new Date(now);d.setDate(d.getDate()-n);return d};

export function analyse(history,now=Date.now()){
 const trained=new Set(history.map(h=>dayKey(h.t)));
 // A streak stays alive until the end of the day after the last session.
 let streak=0,i=trained.has(dayKey(now))?0:1;
 while(trained.has(dayKey(daysAgo(i++,now))))streak++;
 const week=[...Array(14)].map((_,k)=>{
  const date=daysAgo(13-k,now),key=dayKey(date);
  return {date,count:history.filter(h=>dayKey(h.t)===key).reduce((n,h)=>n+(h.unit==='reps'?h.value:0),0)};
 });
 return {streak,days:trained.size,week,tests:history.filter(h=>h.mode==='minute').slice(-10)};
}

const tile=(value,label)=>el('div',{className:'tile'},el('b',{textContent:value}),el('small',{textContent:label}));
const card=(title,...kids)=>el('div',{className:'card'},el('h3',{textContent:title}),...kids);
const empty=text=>el('p',{className:'muted',textContent:text});

function chart(points,label){
 const max=Math.max(1,...points.map(p=>p.value));
 const box=el('div',{className:'chart'},...points.map(p=>{
  const bar=el('i');bar.style.height=(p.value/max*100)+'%';
  return el('div',{title:`${p.name}: ${p.value}`},el('em',{textContent:p.value||''}),el('span',{},bar),el('small',{textContent:p.short}));
 }));
 box.setAttribute('role','img');
 box.setAttribute('aria-label',label+': '+points.map(p=>p.name+' '+p.value).join(', '));
 return box;
}

function renderProfile(failed){
 const box=$('#profile');
 if(!user)return box.replaceChildren(card('Your profile',empty('Sign in to see your records and analytics.'),el('button',{className:'go',textContent:'Sign in',onclick:openLogin})));
 if(failed)return box.replaceChildren(card('Your profile',empty(failed),el('button',{textContent:'Try again',onclick:loadMe})));
 const history=me.history||[],totals=me.totals||{sessions:0,reps:0,secs:0},a=analyse(history);
 const name=user.displayName||me.name||'Athlete',since=user.metadata?.creationTime;
 const date=t=>new Date(t).toLocaleDateString(undefined,{day:'numeric',month:'short'});

 const head=el('div',{className:'card who'},el('span',{className:'avatar',textContent:name[0].toUpperCase()}),
  el('div',{},el('h2',{textContent:name}),el('small',{textContent:user.email||''}),
   el('small',{textContent:since?'Member since '+new Date(since).toLocaleDateString(undefined,{month:'long',year:'numeric'}):''})));

 const stats=el('div',{className:'tiles'},
  tile(me.best,'Best 1-minute reps'),tile(me.points,'Mission points'),
  tile(me.rank?.best?'#'+me.rank.best:'–','Reps rank'),tile(me.rank?.points?'#'+me.rank.points:'–','Points rank'),
  tile(a.streak,'Day streak'),tile(`${me.done.length}/${MOVES.length}`,'Missions done'),
  tile(totals.sessions,'Sessions'),tile(totals.reps,'Total reps'),tile(totals.secs,'Seconds held'));

 const activity=card('Reps, last 14 days',chart(a.week.map(d=>({value:d.count,name:date(d.date),short:d.date.getDate()})),'Reps per day'));

 const trend=card('1-minute test progress',a.tests.length?chart(a.tests.map((h,i)=>({value:h.value,name:date(h.t),short:i+1})),'1-minute test results'):empty('Finish a 1-minute test to start your progress chart.'));

 const records=Object.entries(me.records||{});
 const recordCard=card('Personal records',records.length?el('ul',{},...records.map(([mode,value])=>
  el('li',{},el('span',{textContent:moveName(mode)}),el('b',{className:'score',textContent:value+(MOVES.find(m=>m.id===mode)?.unit==='sec'?' s':'')})))):empty('No records yet.'));

 const recent=card('Recent sessions',history.length?el('ul',{},...history.slice(-8).reverse().map(h=>
  el('li',{},el('span',{},moveName(h.mode),el('small',{textContent:date(h.t)})),el('b',{textContent:h.value+(h.unit==='sec'?' s':' reps')})))):empty('Your sessions will appear here.'));

 box.replaceChildren(head,stats,activity,trend,recordCard,recent,
  el('button',{textContent:'Sign out',onclick:()=>A.signOut(auth)}));
}

async function loadBoard(){
 const list=$('#ranks'),note=t=>list.replaceChildren(el('li',{textContent:t}));
 note('Loading…');
 const wanted=board;
 try{
  const rows=await api('/leaderboard/'+wanted);
  if(wanted!==board)return;
  if(!rows.length)return note('No scores yet. Be the first.');
  list.replaceChildren(...rows.map((r,i)=>el('li',{},el('b',{textContent:i+1}),el('span',{textContent:r.name}),el('b',{className:'score',textContent:r.score}))));
 }catch(e){note(e.message)}
}

/* ---------- friend challenges ---------- */
async function share(id){
 const url=location.origin+'/?duel='+encodeURIComponent(id);
 try{
  if(navigator.share)await navigator.share({title:'Calisthenic challenge',url});
  else{await navigator.clipboard.writeText(url);alert('Link copied.')}
 }catch(e){if(e.name!=='AbortError')prompt('Copy this link:',url)}
}

async function loadDuels(){
 const list=$('#dlist');
 if(!user)return list.replaceChildren(el('p',{textContent:'Sign in to see your challenges.'}));
 try{
  const duels=await api('/duels');
  list.replaceChildren(...duels.map(d=>{
   const head=el('div',{className:'row'},el('div',{},el('b',{textContent:moveName(d.mode)}),el('small',{textContent:d.open?'Open':'Ended'})));
   if(d.open){
    if(!d.played)head.append(el('button',{textContent:'Play',onclick:()=>start(d.mode,d.id)}));
    head.append(el('button',{textContent:'Share',onclick:()=>share(d.id)}));
   }
   const scores=[...d.rows].sort((a,b)=>(b.score??-1)-(a.score??-1)).map(r=>el('li',{},el('span',{textContent:r.name}),el('b',{className:'score',textContent:r.score??'–'})));
   return el('div',{},head,el('ol',{},...scores));
  }));
 }catch(e){list.replaceChildren(el('p',{textContent:e.message}))}
}

async function joinPending(){
 if(!pendingDuel)return;
 if(!user)return openLogin();
 const id=pendingDuel;pendingDuel=null;
 history.replaceState(null,'','/');
 try{await api(`/duels/${encodeURIComponent(id)}/join`,'POST')}catch(e){alert(e.message)}
 show('duels');
}

/* ---------- pose reading ---------- */
// Landmark numbers: left/right shoulder 11/12, elbow 13/14, wrist 15/16, hip 23/24, knee 25/26, ankle 27/28.
function angle(a,b,c){
 const u=[a.x-b.x,a.y-b.y,(a.z||0)-(b.z||0)],v=[c.x-b.x,c.y-b.y,(c.z||0)-(b.z||0)];
 const d=(u[0]*v[0]+u[1]*v[1]+u[2]*v[2])/(Math.hypot(...u)*Math.hypot(...v)||1);
 return Math.acos(Math.max(-1,Math.min(1,d)))*180/Math.PI;
}
const tilt=(a,b)=>Math.atan2(Math.abs(b.y-a.y),Math.abs(b.x-a.x))*180/Math.PI; // 0 = level, 90 = upright
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const seen=(p,ids)=>ids.every(i=>(p[i].visibility??1)>.5);

// p: screen landmarks in pixels (y grows downward). w: 3D landmarks in metres.
// Returns {msg} when the position is wrong, {pos:'start'|'bent'|'mid'} for reps, {hold:true} for holds.
export function read(id,p,w){
 const no=msg=>({msg});
 const phase=(value,bent,start)=>({pos:value<bent?'bent':value>start?'start':'mid'});
 const front=['wide','diamond','pullup'].includes(id);
 if(front){
  if(!seen(p,[11,12,13,14,15,16]))return no('Keep shoulders and hands in frame');
  const sw=dist(p[11],p[12]),shoulderY=(p[11].y+p[12].y)/2,wristY=(p[15].y+p[16].y)/2;
  const elbow=(angle(w[11],w[13],w[15])+angle(w[12],w[14],w[16]))/2;
  if(id==='pullup'){
   if(wristY>shoulderY)return no('Grab the bar with hands overhead');
   return phase(elbow,85,150);
  }
  if(wristY<shoulderY)return no('Get into push-up position');
  if(seen(p,[23,24])&&(p[23].y+p[24].y)/2-shoulderY>1.1*sw)return no('Get down on the floor');
  const spread=dist(p[15],p[16])/(sw||1);
  if(id==='wide'&&spread<1.5)return no('Move your hands wider');
  if(id==='diamond'&&spread>.8)return no('Bring your hands together');
  return phase(elbow,100,150);
 }
 // Side view: use whichever side the camera sees better.
 const score=s=>[11,13,15,23,25,27].reduce((t,i)=>t+(p[i+s].visibility??1),0),s=score(1)>score(0)?1:0;
 const sh=p[11+s],el_=p[13+s],wr=p[15+s],hip=p[23+s],knee=p[25+s],ank=p[27+s];
 const need=id==='knee'?[11,13,15,23,25]:id==='squat'||id==='lunge'?[11,23,25,27]:[11,13,15,23,25,27];
 if(!seen(p,need.map(i=>i+s)))return no('Get your whole body in frame');
 const elbow=angle(sh,el_,wr),body=angle(sh,hip,ank),kneeBend=angle(hip,knee,ank);
 const level=tilt(sh,ank)<35&&body>150;
 switch(id){
  case 'minute':
  case 'pushup':return level?phase(elbow,95,155):no('Body straight and level');
  case 'knee':return tilt(sh,knee)<50&&angle(sh,hip,knee)>145?phase(elbow,95,155):no('Keep hips in line with knees');
  case 'incline':return ank.y<sh.y&&tilt(sh,ank)<50&&body>145?phase(elbow,95,150):no('Raise your feet, body straight');
  case 'squat':return tilt(sh,hip)>40?phase(kneeBend,100,160):no('Keep your chest up');
  case 'lunge':{
   if(tilt(sh,hip)<60)return no('Keep your torso upright');
   const a=angle(p[23],p[25],p[27]),b=angle(p[24],p[26],p[28]);
   return {pos:Math.max(a,b)<130&&Math.min(a,b)<110?'bent':Math.min(a,b)>155?'start':'mid'};
  }
  case 'dip':return tilt(sh,hip)>55&&wr.y>sh.y?phase(elbow,100,155):no('Stay upright, hands below shoulders');
  case 'pike':return hip.y<sh.y&&body<125&&wr.y>sh.y?phase(elbow,100,150):no('Lift your hips high');
  case 'plank':return tilt(sh,ank)<30&&body>160&&wr.y>hip.y?{hold:true}:no('Hold a straight line');
  case 'lsit':return body>55&&body<125&&kneeBend>150&&tilt(hip,ank)<25&&wr.y>hip.y?{hold:true}:no('Legs straight and level');
 }
 return no('Unknown move');
}

// Turns a stream of pose readings into rep times and hold length. t is ms since the start.
export function counter(){
 const c={reps:[],held:0,best:0,armed:false,bent:false,since:null,lastGood:0};
 c.add=(r,t)=>{
  if(r.hold){
   if(c.since===null||t-c.lastGood>700)c.since=t;
   c.lastGood=t;c.held=(t-c.since)/1000;c.best=Math.max(c.best,c.held);
  }else if(c.since!==null&&t-c.lastGood>700){c.since=null;c.held=0}
  if(r.pos==='start'){
   if(c.bent&&(!c.reps.length||t-c.reps.at(-1)>=500))c.reps.push(Math.round(t));
   c.bent=false;c.armed=true;
  }else if(r.pos==='bent'&&c.armed)c.bent=true;
 };
 return c;
}

/* ---------- camera session ---------- */
async function loadDetector(){
 if(detector)return detector;
 const v=await import(VISION+'/vision_bundle.mjs');
 const files=await v.FilesetResolver.forVisionTasks(VISION+'/wasm');
 return detector=await v.PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:MODEL},runningMode:'VIDEO',numPoses:1});
}

const sleep=ms=>new Promise(r=>setTimeout(r,ms));

function close(){
 if(!run)return;
 cancelAnimationFrame(run.frame);
 run.stream?.getTracks().forEach(t=>t.stop());
 run.lock?.release().catch(()=>{});
 run=null;$('#cam').hidden=true;
}

async function start(mode,duel){
 if(!user)return openLogin();
 if(run)return;
 const m=MOVES.find(x=>x.id===mode),timed=mode==='minute'||!!duel;
 const video=$('video'),msg=$('#msg'),me_=run={mode,duel,m,timed,c:counter()};
 $('#cam').hidden=false;$('#title').textContent=moveName(mode);
 $('#count').textContent='0';$('#time').textContent='';msg.textContent='Starting camera…';
 try{
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
  if(run!==me_)return stream.getTracks().forEach(t=>t.stop());
  me_.stream=stream;video.srcObject=stream;await video.play();
  navigator.wakeLock?.request('screen').then(l=>{if(run===me_)me_.lock=l;else l.release()}).catch(()=>{});
  msg.textContent='Loading pose model…';
  await loadDetector();
  for(let i=5;i>0;i--){if(run!==me_)return;msg.textContent=(m?m.tip:'Turn sideways to the camera.')+' Starting in '+i;await sleep(1000)}
  if(run!==me_)return;
  // The server's clock starts here, so only call it once the camera and model are ready.
  me_.id=(await api('/start','POST',{mode,duel})).id;
  if(run!==me_)return;
  me_.t0=performance.now();msg.textContent='Go!';
  me_.frame=requestAnimationFrame(tick);
 }catch(e){
  if(run!==me_)return;
  close();alert(e.name==='NotAllowedError'?'Allow camera access to train.':e.message);
 }
}

function tick(){
 const r=run;if(!r)return;
 const video=$('video'),now=performance.now(),t=now-r.t0;
 if(video.currentTime!==r.lastFrame){
  r.lastFrame=video.currentTime;
  const out=detector.detectForVideo(video,now);
  const marks=out.landmarks?.[0];
  if(marks){
   const px=marks.map(k=>({x:k.x*video.videoWidth,y:k.y*video.videoHeight,visibility:k.visibility}));
   const result=read(r.mode,px,out.worldLandmarks[0]);
   r.c.add(result,t);
   $('#msg').textContent=result.msg||'';
  }else{r.c.add({},t);$('#msg').textContent='Step into the frame'}
 }
 const sec=r.m?.unit==='sec';
 $('#count').textContent=sec?Math.floor(r.c.held):r.c.reps.length;
 $('#time').textContent=r.timed?Math.max(0,Math.ceil((60000-t)/1000))+' s left':`Target ${r.m.target}`;
 const reached=!r.timed&&(sec?r.c.held>=r.m.target+.2:r.c.reps.length>=r.m.target);
 if(reached||(r.timed&&t>=60000)||(!r.timed&&t>=14*60000))return finish();
 r.frame=requestAnimationFrame(tick);
}

async function finish(){
 const r=run;if(!r)return;
 const body={id:r.id,reps:r.c.reps.slice(0,200),held:r.c.best};
 close();
 try{
  const out=await api('/submit','POST',body);
  if(r.duel)alert(`Your challenge score: ${out.score}`);
  else if(r.m)alert(out.earned?`Mission complete! +${out.earned} points`:'Mission complete!');
  else alert(`${body.reps.length} reps. Your best: ${out.best}`);
 }catch(e){alert(e.message)}
 await loadMe();
 if(r.duel)loadDuels();
}

function stop(){
 const r=run;if(!r)return;
 // A test or challenge only counts after the full minute.
 if(r.id&&r.timed&&!confirm(r.duel?'Stop now? This uses up your attempt.':'Stop now? This score will not be saved.'))return;
 close();
}

/* ---------- sign in ---------- */
function openLogin(){
 $('#err').textContent=auth?'':'Sign-in is not set up yet.';
 if(!$('#login').open)$('#login').showModal();
}
async function attempt(action){
 if(!auth)return $('#err').textContent='Sign-in is not set up yet.';
 $('#err').textContent='';
 try{await action()}catch(e){$('#err').textContent=(e.code||e.message).replace('auth/','').replaceAll('-',' ')}
}

async function initAuth(){
 if(!CFG.firebase?.apiKey)return;
 const [app,a]=await Promise.all([import(FB+'firebase-app.js'),import(FB+'firebase-auth.js')]);
 A=a;auth=A.getAuth(app.initializeApp(CFG.firebase));
 A.onAuthStateChanged(auth,async u=>{
  user=u;$('#acct').textContent=u?(u.displayName||u.email||'A')[0].toUpperCase():'Sign in';
  $('#acct').classList.toggle('avatar',!!u);$('#acct').setAttribute('aria-label',u?'Your profile':'Sign in');
  if(u&&$('#login').open&&!$('#up').disabled)$('#login').close();
  await loadMe();
  if(!$('#duels').hidden)loadDuels();
  if(pendingDuel)joinPending();
 });
}

function wire(){
 $$('nav button').forEach(b=>b.onclick=()=>show(b.dataset.v));
 $$('[data-b]').forEach(b=>b.onclick=()=>{board=b.dataset.b;$$('[data-b]').forEach(x=>x.classList.toggle('on',x===b));loadBoard()});
 $$('[data-start]').forEach(b=>b.onclick=()=>start(b.dataset.start));
 $('#stop').onclick=stop;
 $('#dmode').replaceChildren(el('option',{value:'minute',textContent:moveName('minute')}),...MOVES.map(m=>el('option',{value:m.id,textContent:m.name})));
 $('#create').onclick=async()=>{
  if(!user)return openLogin();
  try{const {id}=await api('/duels','POST',{mode:$('#dmode').value});await loadDuels();await share(id)}catch(e){alert(e.message)}
 };
 $('#acct').onclick=()=>user?show('profile'):openLogin();
 $$('[data-go]').forEach(b=>b.onclick=()=>show(b.dataset.go));
 $('#close').onclick=()=>$('#login').close();
 const mail=()=>$('#mail').value.trim(),pass=()=>$('#pass').value;
 $('#google').onclick=()=>attempt(()=>A.signInWithPopup(auth,new A.GoogleAuthProvider()));
 $('#in').onclick=()=>attempt(()=>A.signInWithEmailAndPassword(auth,mail(),pass()));
 $('#up').onclick=()=>attempt(async()=>{
  const name=$('#name').value.trim();
  if(!name)throw new Error('Enter a display name.');
  if(pass().length<8)throw new Error('Use at least 8 characters.');
  $('#up').disabled=true;
  try{
   const {user:u}=await A.createUserWithEmailAndPassword(auth,mail(),pass());
   await A.updateProfile(u,{displayName:name});
   await u.getIdToken(true); // so the server sees the display name
   $('#login').close();
   $('#acct').textContent=name[0].toUpperCase();await loadMe();
  }finally{$('#up').disabled=false}
 });
 $('#reset').onclick=()=>attempt(async()=>{await A.sendPasswordResetEmail(auth,mail());$('#err').textContent='Check your email for a reset link.'});
}

function ads(){
 if(!CFG.ads)return;
 document.head.append(el('script',{async:true,crossOrigin:'anonymous',src:'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+encodeURIComponent(CFG.ads)}));
}

wire();renderHome();renderMissions();renderProfile();ads();
initAuth().catch(e=>console.error(e));
