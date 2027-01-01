"use strict";
const $ = (s, root=document) => root.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, x => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const fmt = v => new Intl.NumberFormat().format(v);
const dateKey = (v=Date.now()) => {const d=new Date(v);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
const dayOffset = (n, date=Date.now()) => {let d=new Date(date);d.setDate(d.getDate()+n);return d.getTime();};
const humanDate = v => new Date(v).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
const PLATFORMS = {local:{label:"Forge",mark:"F",host:[]},leetcode:{label:"LeetCode",mark:"LC",host:["leetcode.com","www.leetcode.com"],profile:h=>"https://leetcode.com/u/"+encodeURIComponent(h)+"/"},codeforces:{label:"Codeforces",mark:"CF",host:["codeforces.com","www.codeforces.com"],profile:h=>"https://codeforces.com/profile/"+encodeURIComponent(h)},gfg:{label:"GeeksforGeeks",mark:"GfG",host:["geeksforgeeks.org","www.geeksforgeeks.org","practice.geeksforgeeks.org"],profile:h=>"https://www.geeksforgeeks.org/user/"+encodeURIComponent(h)+"/"},codechef:{label:"CodeChef",mark:"CC",host:["codechef.com","www.codechef.com"],profile:h=>"https://www.codechef.com/users/"+encodeURIComponent(h)},atcoder:{label:"AtCoder",mark:"AC",host:["atcoder.jp"],profile:h=>"https://atcoder.jp/users/"+encodeURIComponent(h)}};
function safeUrl(url,platform){
  try {const u=new URL(url);return u.protocol==="https:" && !u.username && !u.password && PLATFORMS[platform]?.host.includes(u.hostname) ? u.href : "";}catch{return "";}
}
const STORE="dsa-forge-v1";
const defaults=()=>({version:1,name:"",goal:3,language:"python",order:[],focus:[],accounts:[],active:{},records:{},drafts:{},notes:{},bookmarks:[],custom:[],activity:[],imports:{},theme:"ember",checkpoints:{},sprint:null});
let state=defaults(),catalog,config={runner:false,node:false},view="dashboard",topicId=null,problemId=null,hintCount=0,result=null,modal=null,navOpen=false,activeLanguage="python",filter={query:"",topic:"all",platform:"all",difficulty:"all",status:"all"},page=1,toastTimer,quizFeedback=null,stageFilter="all",syncing=new Set();
try {const saved=JSON.parse(localStorage.getItem(STORE)||"null");if(saved?.version===1)state={...defaults(),...saved,checkpoints:saved.checkpoints&&typeof saved.checkpoints==="object"?saved.checkpoints:{}};}catch{}
function save(){try{localStorage.setItem(STORE,JSON.stringify(state));}catch(e){toast("Could not save locally. Export a backup and free browser storage.");}}
function toast(msg){const el=$("#toast");el.textContent=msg;el.classList.add("visible");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("visible"),3500);}
const topics=()=>catalog.topics;
const allProblems=()=>[...catalog.problems,...state.custom];
const pBy=id=>allProblems().find(p=>p.id===id);
const tBy=id=>topics().find(t=>t.id===id);
const selectedAccount=platform=>platform==="local"?"local":state.active[platform]||"unlinked:"+platform;
const key=(p,account=selectedAccount(p.platform))=>account+"|"+p.id;
const rec=(p,account)=>state.records[key(p,account)]||{};
const solved=p=>rec(p).status==="solved";
const recordStatus=p=>rec(p).status||"new";
const platformName=p=>PLATFORMS[p]?.label||p;
const platformIcon=p=>'<span class="platform-icon '+esc(p)+'">'+esc(PLATFORMS[p]?.mark||"?")+'</span>';
const pct=(a,b)=>b?Math.round(a/b*100):0;
const difficulty=p=>'<span class="difficulty '+esc(p.difficulty.toLowerCase())+'">'+esc(p.difficulty)+'</span>';
const bar=n=>'<div class="bar" role="progressbar" aria-label="Completion" aria-valuenow="'+n+'" aria-valuemin="0" aria-valuemax="100"><span style="width:'+n+'%"></span></div>';
const btn=(label,action,extra="",kind="")=>'<button type="button" class="btn '+kind+'" data-action="'+action+'" '+extra+'>'+label+'</button>';
const statusIcon=p=>'<span class="solved '+(solved(p)?"done":recordStatus(p)==="attempted"?"attempted":"")+'" title="'+(solved(p)?"Completed":recordStatus(p)==="attempted"?"Attempted":"Not started")+'">'+(solved(p)?"✓":recordStatus(p)==="attempted"?"·":"")+'</span>';
const accountLabel=p=>p.platform==="local"?"Local practice":state.accounts.find(a=>a.id===selectedAccount(p.platform))?.handle||"Unlinked practice";
function logActivity(type,p,account=selectedAccount(p.platform),timestamp=Date.now()){
  state.activity.push({type,pid:p.id,account,platform:p.platform,timestamp});
  if(state.activity.length>10000)state.activity=state.activity.slice(-10000);
}
function updateRecord(p,status,source="self",confidence="medium",timestamp=Date.now(),account=selectedAccount(p.platform),submissionId=""){
  const k=key(p,account), old=state.records[k]||{}, same=old.status===status;
  const ranks={self:0,local:1,import:1,codeforces:2};
  const effectiveStatus=old.status==="solved"&&status!=="solved"?"solved":status;
  // A past failed API submission is not evidence of a later manual acceptance.
  const evidence=old.status==="solved" && (status!=="solved" || (ranks[old.source]??0)>(ranks[source]??0)) ? old.source : source;
  const intervals={low:1,medium:3,high:7};
  const preserve=effectiveStatus==="solved"&&status!=="solved"&&source!=="self";
  state.records[k]={...old,status:effectiveStatus,source:evidence,confidence:preserve?old.confidence:confidence,solvedAt:status==="solved"?Math.max(old.solvedAt||0,timestamp):old.solvedAt||0,
    last:Math.max(old.last||0,timestamp),due:preserve?old.due:dayOffset(intervals[confidence]||3,timestamp),
    submissionId:submissionId||old.submissionId||""};
  if(!same||source==="local"||source==="self")logActivity(status==="solved"?"completed":"attempt",p,account,timestamp);
  save();
}
function reviewDue(){
  return allProblems().filter(p=>rec(p).status && rec(p).due<=Date.now()).sort((a,b)=>rec(a).due-rec(b).due);
}
function orderedTopics(){
  const known=topics().map(t=>t.id);
  return [...new Set([...state.order.filter(id=>known.includes(id)),...known])].map(tBy);
}
function stats(){
  const ps=allProblems(),done=ps.filter(solved),activeDays=new Map();
  for(const a of state.activity){const d=dateKey(a.timestamp);activeDays.set(d,(activeDays.get(d)||0)+1);}
  const today=dateKey(),todayCount=new Set(state.activity.filter(a=>a.type==="completed"&&dateKey(a.timestamp)===today).map(a=>a.pid)).size;
  let streak=0,offset=activeDays.has(today)?0:1;
  while(activeDays.has(dateKey(dayOffset(-offset)))){streak++;offset++;}
  return {total:ps.length,done:done.length,activeDays,todayCount,streak,completion:pct(done.length,ps.length),due:reviewDue().length};
}
function roadmapCount(t){const ps=allProblems().filter(p=>p.topic===t.id);return {total:ps.length,done:ps.filter(solved).length};}
function plan(){
  const due=reviewDue(), route=orderedTopics(),recommended=journey().current;
  const priorities=state.focus.length?route.filter(t=>state.focus.includes(t.id)):state.order.length?route:recommended?[recommended,...route.filter(t=>t.id!==recommended.id)]:route;
  const candidates=[...priorities,...orderedTopics().filter(t=>!priorities.includes(t))].flatMap(t=>allProblems().filter(p=>p.topic===t.id&&!solved(p)));
  // Revisit due records first, avoid repeats and prioritize partially attempted problems.
  let ids=new Set();
  return [...due,...candidates].filter(p=>{if(ids.has(p.id))return false;ids.add(p.id);return true;}).slice(0,state.goal);
}
// Theme palettes are original, not licensed characters, logos or film artwork.
const THEMES={
 ember:{label:"Ember Forge",caption:"Charcoal · copper",mark:"✦",swatches:["#17191c","#e6a86b","#303839"]},
 frost:{label:"Winter Lodge",caption:"Glacier · midnight blue",mark:"❄",swatches:["#121d2b","#91d4ee","#29465d"]},
 summer:{label:"Summer Studio",caption:"Sunlight · terracotta",mark:"☀",swatches:["#fff7e9","#a74f25","#f0d3ae"]},
 web:{label:"Web District",caption:"Superhero-inspired city nights",mark:"◇",swatches:["#111b32","#f77c82","#365e95"]},
 arcane:{label:"Arcane Library",caption:"Wizard-school atmosphere",mark:"✧",swatches:["#1b2520","#e0c983","#40594a"]},
 orbit:{label:"Orbital Station",caption:"Retro sci-fi · ultraviolet",mark:"◉",swatches:["#18162b","#c5a9ff","#4d4074"]},
 noir:{label:"Noir Detective",caption:"Cinema monochrome",mark:"⌕",swatches:["#181818","#d7d2c5","#515151"]}
};
const themeKey=()=>Object.hasOwn(THEMES,state.theme)?state.theme:"ember";
const stages=()=>catalog.stages||[];
const curriculum=()=>catalog.problems;
const topicProblems=t=>curriculum().filter(p=>p.topic===t.id);
const passedCheckpoint=id=>state.checkpoints?.[id]?.passed===true;
function moduleProgress(t){
  const ps=topicProblems(t),done=ps.filter(solved).length,quiz=passedCheckpoint(t.id);
  const core=ps.filter(p=>p.difficulty!=="Easy"),practice=ps.length>0&&done>=Math.ceil(ps.length*.6)&&(!core.length||core.some(solved));
  return {done,total:ps.length,quiz,practice,clear:quiz&&practice,mastered:quiz&&ps.length>0&&done===ps.length};
}
function stageProgress(stage){
  const modules=stage.topics.map(tBy).filter(Boolean).map(moduleProgress);
  return {cleared:modules.filter(m=>m.clear).length,mastered:modules.filter(m=>m.mastered).length,total:modules.length,done:modules.reduce((n,m)=>n+m.done,0),problems:modules.reduce((n,m)=>n+m.total,0)};
}
function journey(){
 const stageRows=stages().map(s=>({...s,...stageProgress(s)}));
 const next=stageRows.find(s=>s.cleared<s.total);
 const active=next||stageRows.at(-1);
 const current=active?.topics.map(tBy).find(t=>t&&!moduleProgress(t).clear)||active?.topics.map(tBy).find(t=>t&&!moduleProgress(t).mastered);
 const cleared=stageRows.reduce((n,s)=>n+s.cleared,0),mastered=stageRows.reduce((n,s)=>n+s.mastered,0);
 const xp=curriculum().filter(solved).reduce((n,p)=>n+({Easy:10,Medium:20,Hard:35}[p.difficulty]||0),0)+topics().filter(t=>passedCheckpoint(t.id)).length*25;
 const level=Math.floor(xp/100)+1;
 return {stageRows,active,current,cleared,mastered,xp,level,levelPct:xp%100,complete:!next};
}
function getBadges(){
 const j=journey(),s=stats();
 return [["First spark","Solve your first curriculum problem",curriculum().some(solved),"✦"],["Steady hand","Maintain a 3-day local streak",s.streak>=3,"⚡"],["Pattern apprentice","Clear 3 modules",j.cleared>=3,"⬡"],["First chapter","Clear the Foundry stage",!!j.stageRows[0]&&j.stageRows[0].cleared===j.stageRows[0].total,"⌁"],["Deep work","Master 10 modules",j.mastered>=10,"◆"],["Forge master","Master every curriculum module",j.mastered===topics().length,"★"]];
}
function checkpointResult(t,answers){
 const qs=t.checkpoint||[],score=qs.filter((q,i)=>Number.isInteger(answers[i])&&answers[i]===q.answer).length;
 return {score,total:qs.length,passed:qs.length>0&&score===qs.length,answers};
}
function checkpointCard(t){
 const progress=moduleProgress(t),feedback=quizFeedback?.id===t.id?quizFeedback:null;
 return '<section class="panel checkpoint" id="checkpoint"><div class="panel-head"><div><h2>Concept checkpoint</h2><p>Test the idea, not memorized syntax. Answer both questions correctly.</p></div><span class="tag '+(progress.quiz?"local":"")+'">'+(progress.quiz?"✓ Passed":"25 XP")+'</span></div><form class="stack" id="checkpoint-form" data-id="'+esc(t.id)+'">'+(t.checkpoint||[]).map((q,i)=>'<fieldset class="quiz-question"><legend>'+esc(q.question)+'</legend>'+q.choices.map((c,k)=>'<label class="quiz-option '+(feedback&&k===q.answer?"correct":feedback&&feedback.answers[i]===k&&k!==q.answer?"incorrect":"")+'"><input type="radio" required name="q'+i+'" value="'+k+'" '+(feedback?.answers[i]===k?"checked":"")+'><span>'+esc(c)+'</span></label>').join("")+(feedback?'<p class="small quiz-explain">'+esc(q.explanation)+'</p>':"")+'</fieldset>').join("")+(feedback?'<div class="quiz-result '+(feedback.passed?"pass":"")+'" role="status"><strong>'+feedback.score+'/'+feedback.total+' correct</strong> · '+(feedback.passed?"Checkpoint complete!":"Review the explanations and try again.")+'</div>':"")+'<button class="btn primary" type="submit">'+(feedback?"Check again":"Check answers")+'</button></form></section>';
}
function themesPanel(){
 return '<div class="theme-grid">'+Object.entries(THEMES).map(([id,t])=>'<button class="theme-option '+(themeKey()===id?"chosen":"")+'" data-action="set-theme" data-id="'+id+'" aria-pressed="'+(themeKey()===id)+'"><span class="theme-preview" style="--preview-bg:'+t.swatches[0]+';--preview-accent:'+t.swatches[1]+';--preview-secondary:'+t.swatches[2]+'"><i></i><span>'+esc(t.mark)+'</span><b></b><b></b></span><span class="theme-label"><span><strong>'+esc(t.label)+'</strong><small>'+esc(t.caption)+'</small></span>'+(themeKey()===id?'<span class="theme-check">✓</span>':"")+'</span></button>').join("")+'</div>';
}
function stageLabel(t){return stages().find(s=>s.topics.includes(t.id))?.name||"Practice"}
function stageMap(stage,index,j){
 const current=stage.id===j.active?.id,cleared=stage.cleared===stage.total,show=stageFilter==="all"||stageFilter===stage.id;
 if(!show)return "";
 return '<section class="stage-section '+(current?"current":"")+'"><header class="stage-head"><div class="stage-emblem" aria-hidden="true">'+["✦","⌁","⬡","◇","⌬","★"][index]+'</div><div><span class="small">Chapter '+(index+1)+' · '+esc(stage.name)+'</span><h2>'+esc(stage.description)+'</h2></div><div class="stage-summary"><strong>'+stage.cleared+'/'+stage.total+' cleared</strong><span class="small">'+stage.done+'/'+stage.problems+' solved</span></div></header><div class="journey-track">'+stage.topics.map((id,i)=>{const t=tBy(id),m=moduleProgress(t),next=t.id===j.current?.id;return '<article class="journey-stop '+(m.mastered?"mastered":m.clear?"cleared":next?"current":"")+'" style="--step:'+i+'"><div class="path-node" aria-hidden="true">'+(m.mastered?"★":m.clear?"✓":next?"▶":String(i+1))+'</div><div class="stop-body"><div class="row between"><button class="stop-title" data-action="open-topic" data-id="'+esc(id)+'">'+esc(t.title)+'</button><button class="star '+(state.focus.includes(id)?"active":"")+'" data-action="focus-topic" data-id="'+esc(id)+'" aria-label="Toggle priority for '+esc(t.title)+'">'+(state.focus.includes(id)?"★":"☆")+'</button></div><p class="small">'+esc(t.subtitle)+'</p>'+bar(pct(m.done,m.total))+'<div class="row between stop-meta"><span class="small">'+m.done+'/'+m.total+' problems · '+(m.quiz?"checkpoint passed":"checkpoint pending")+'</span><span class="step-state">'+(m.mastered?"Mastered":m.clear?"Cleared":next?"Recommended":"Open")+'</span></div></div><button class="btn '+(next?"primary":"ghost")+' stop-cta" data-action="open-topic" data-id="'+esc(id)+'">'+(m.mastered?"Review":next?"Continue":"Study")+' <span aria-hidden="true">→</span></button></article>'}).join("")+'</div></section>';
}
function openView(next,id=null){
  view=next; navOpen=false;modal=null;quizFeedback=null;
  if(next==="topic")topicId=id;
  if(next==="problem"){
    problemId=id;let p=pBy(id);if(!p){view="bank";return render();}
    hintCount=0;result=null;activeLanguage=p.platform==="local"&& !["python","javascript"].includes(state.language)?"python":state.language;
  }
  if(next==="bank"){page=1;}
  render();window.scrollTo({top:0,behavior:"instant"});
}
const NAV=[["dashboard","⌂","Overview"],["roadmap","⌁","Learning path"],["bank","<>","Problem bank"],["review","⟲","Review queue"],["achievements","✦","Achievements"],["sprint","◷","Practice sprint"],["accounts","◎","Accounts"],["settings","⚙","Settings"]];
function nav(){
  const j=journey();
  return '<aside class="sidebar '+(navOpen?"open":"")+'"><div class="brand"><span class="logo-mark">⌬</span><div><strong>DSA Forge</strong><span>YOUR TRAINING GROUND</span></div></div><div><div class="nav-label">Training</div><nav class="nav" aria-label="Primary navigation">'+NAV.slice(0,6).map(([v,i,l])=>'<button data-action="nav" data-view="'+v+'" class="'+(view===v||view==="topic"&&v==="roadmap"||view==="problem"&&v==="bank"?"active":"")+'"><span class="nav-icon">'+esc(i)+'</span>'+l+(v==="review"&&reviewDue().length?' <span class="tag">'+reviewDue().length+'</span>':"")+'</button>').join("")+'</nav></div><div><div class="nav-label">Workspace</div><nav class="nav">'+NAV.slice(6).map(([v,i,l])=>'<button data-action="nav" data-view="'+v+'" class="'+(view===v?"active":"")+'"><span class="nav-icon">'+esc(i)+'</span>'+l+'</button>').join("")+'</nav></div><div class="sidebar-bottom"><div class="row"><span class="avatar">'+esc((state.name||"You")[0].toUpperCase())+'</span><div style="min-width:0"><strong>'+esc(state.name||"Your workspace")+'</strong><div class="tiny">Stored on this device</div></div></div><div class="divider"></div><div class="row between small"><span>Level '+j.level+'</span><b class="accent">'+j.xp+' XP</b></div>'+bar(j.levelPct)+'<button type="button" class="btn sm ghost" style="width:100%;margin-top:10px" data-action="nav" data-view="accounts">Manage accounts</button></div></aside>';
}
function topbar(){
  const title=view==="topic"?tBy(topicId)?.title:view==="problem"?pBy(problemId)?.title:NAV.find(n=>n[0]===view)?.[2],j=journey(),s=stats();
  return '<header class="topbar"><div class="breadcrumb"><button class="btn sm mobile-toggle" data-action="toggle-nav" aria-label="Open navigation">☰</button><span class="top-workspace">Forge</span><span>/</span><b>'+esc(title||"Overview")+'</b></div><div class="topbar-right"><span class="top-stat streak" title="Forge activity streak"><span aria-hidden="true">⚡</span> '+s.streak+'d</span><span class="top-stat xp" title="Curriculum XP for selected profiles"><span aria-hidden="true">✦</span> '+j.xp+' XP</span>'+btn(esc(THEMES[themeKey()].mark)+' <span class="theme-top-label">Theme</span>','themes','','sm theme-trigger')+'</div></header>';
}
function head(title,sub,action=""){return '<div class="page-head"><div><h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></div>'+action+'</div>';}
function statCard(label,value,sub,icon){return '<div class="panel stat-card"><div class="row between"><span class="stat-label">'+esc(label)+'</span><span class="stat-icon">'+esc(icon)+'</span></div><span class="stat-value">'+esc(value)+'</span><span class="small">'+esc(sub)+'</span></div>';}
function heatmap(activeDays){
  // 84 consecutive local dates, oldest to newest; not a platform streak.
  let cells=[];for(let i=83;i>=0;i--){const d=dateKey(dayOffset(-i)),n=activeDays.get(d)||0;cells.push('<div class="heat-cell" data-n="'+Math.min(n,4)+'" title="'+d+': '+n+' local activity event(s)" aria-label="'+d+': '+n+' events"></div>');}
  return '<div class="heat" aria-label="Local activity for the last 84 days">'+cells.join("")+'</div><div class="row between" style="margin-top:10px"><span class="tiny">84 days ago</span><div class="heat-legend">Less <i></i><i data-n="1"></i><i data-n="2"></i><i data-n="3"></i><i data-n="4"></i> More</div><span class="tiny">Today</span></div>';
}
function dashboard(){
 const s=stats(),j=journey(),daily=plan(),next=daily[0],active=j.current||orderedTopics()[0];
 const completed=curriculum().filter(solved).length;
 const stage=j.active,stageIdx=j.stageRows.findIndex(x=>x.id===stage?.id);
 const week=Array.from({length:7},(_,i)=>{const d=dayOffset(i-6),key=dateKey(d),n=s.activeDays.get(key)||0;return '<div class="week-day"><span>'+esc(new Date(d).toLocaleDateString(undefined,{weekday:"short"}))+'</span><b class="'+(n?"filled":"")+'" title="'+esc(key+": "+n+" events")+'">'+(n?"✓":new Date(d).getDate())+'</b></div>'}).join("");
 const plans=daily.length?daily.map((p,i)=>'<div class="session-item day-item"><span class="task-index">'+(i+1)+'</span><div class="task-title"><button class="problem-title" data-action="open-problem" data-id="'+esc(p.id)+'">'+esc(p.title)+'</button><span class="small">'+esc(tBy(p.topic)?.title||"Custom")+' · '+(rec(p).due<=Date.now()?"Review":"Practice")+'</span></div>'+difficulty(p)+btn("Start","open-problem",'data-id="'+esc(p.id)+'"',"sm ghost")+'</div>').join(""):'<div class="empty"><h3>All caught up!</h3><p>Review your past problems or explore a new checkpoint.</p></div>';
 return '<div class="dashboard"><section class="welcome"><div><p class="eyebrow">'+esc(new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"}))+'</p><h1>'+esc(state.name?"Welcome back, "+state.name.split(" ")[0]+".":"Sharpen your DSA.")+'</h1><p class="muted">One pattern at a time. Make today count.</p></div>'+btn("Learning path →","nav",'data-view="roadmap"',"ghost")+'</section><div class="dash-grid"><div class="stack gap20"><section class="quest-banner"><div class="quest-copy"><span class="quest-label"><span class="quest-signal"></span> Chapter '+(stageIdx+1)+' / '+j.stageRows.length+' · '+esc(stage?.name||"Foundry")+'</span><h2>'+esc(active?.title||"Keep practicing")+'</h2><p>'+esc(active?.subtitle||"Continue your training")+'</p><div class="row wrap">'+(active?btn(j.complete?"Review mastery":"Continue path →","open-topic",'data-id="'+esc(active.id)+'"',"primary"):"")+(next?btn("Practice now","open-problem",'data-id="'+esc(next.id)+'"',"ghost"):"")+'</div></div><div class="quest-art" aria-hidden="true"><div class="arc arc-a"></div><div class="arc arc-b"></div><div class="quest-badge"><span>⌬</span><small>LVL '+j.level+'</small></div><span class="quest-orbit orb-a">✦</span><span class="quest-orbit orb-b">·</span><span class="quest-orbit orb-c">◇</span></div></section><div class="summary-strip"><div><span>Curriculum</span><strong>'+completed+'<small> / '+curriculum().length+'</small></strong>'+bar(pct(completed,curriculum().length))+'</div><div><span>Modules cleared</span><strong>'+j.cleared+'<small> / '+topics().length+'</small></strong>'+bar(pct(j.cleared,topics().length))+'</div><div><span>Mastered</span><strong>'+j.mastered+'<small> / '+topics().length+'</small></strong>'+bar(pct(j.mastered,topics().length))+'</div></div><section class="panel daily-panel"><div class="panel-head"><div><h2>Today’s practice</h2><p>Due reviews first, then your recommended route.</p></div><span class="tag">'+s.todayCount+'/'+state.goal+' completed</span></div><div class="goal-track">'+bar(Math.min(100,pct(s.todayCount,state.goal)))+'</div>'+plans+'</section><section class="panel"><div class="panel-head"><div><h2>Activity</h2><p>84 days · all local practice and imported activity</p></div><span class="tag">'+s.activeDays.size+' active days</span></div>'+heatmap(s.activeDays)+'</section></div><aside class="dash-side stack gap20"><section class="panel level-panel"><div class="row between"><span class="eyebrow">YOUR LEVEL</span><span class="level-medal">✦</span></div><div class="row align-end"><strong class="level-number">'+j.level+'</strong><span class="small">'+esc(stage?.name||"Foundry")+'</span></div><div class="row between small"><span>'+j.xp+' XP earned</span><span>'+ (100-j.levelPct)+' to next</span></div>'+bar(j.levelPct)+'<p class="small">Earn XP from unique solved curriculum problems and concept checkpoints.</p></section><section class="panel streak-panel"><div class="row between"><div><p class="eyebrow">STREAK</p><div class="streak-number">'+s.streak+' <span>day'+(s.streak===1?"":"s")+'</span></div></div><span class="streak-flame" aria-hidden="true">⚡</span></div><p class="small">Local practice activity</p><div class="week">'+week+'</div></section><section class="panel"><div class="panel-head"><h3>Milestones</h3>'+btn("View all","nav",'data-view="achievements"',"sm ghost")+'</div>'+getBadges().slice(0,3).map(([label,desc,earned,mark])=>'<div class="mini-badge"><span class="'+(earned?"earned":"")+'">'+mark+'</span><div><strong>'+esc(label)+'</strong><p class="tiny">'+esc(desc)+'</p></div></div>').join("")+'</section><section class="panel"><div class="panel-head"><h3>Review queue</h3><strong class="review-count">'+s.due+'</strong></div><p class="small">'+(s.due?"Revisit these before moving on.":"No reviews due. Complete a problem to schedule one.")+'</p>'+btn("Open reviews","nav",'data-view="review"',"sm ghost")+'</section></aside></div></div>';
}
const SPRINTS={warmup:{label:"Foundation sprint",minutes:25,levels:["Easy"],mix:["Easy","Easy","Easy"],count:3},interview:{label:"Interview drill",minutes:55,levels:["Easy","Medium"],mix:["Easy","Medium","Medium"],count:3},master:{label:"Mastery mock",minutes:90,levels:["Medium","Hard"],mix:["Medium","Medium","Hard","Hard"],count:4}};
function createSprint(kind,now=Date.now()){
 const spec=SPRINTS[kind];if(!spec)throw Error("Unknown sprint.");
 const eligible=curriculum().filter(p=>spec.levels.includes(p.difficulty));
 const selected=[],used=new Set();
 for(const difficulty of spec.mix){
  const pool=eligible.filter(p=>p.difficulty===difficulty&&!selected.some(x=>x.id===p.id));
  const p=pool.find(p=>!solved(p)&&!used.has(p.topic))||pool.find(p=>!solved(p))||pool.find(p=>!used.has(p.topic))||pool[0];
  if(p){selected.push(p);used.add(p.topic);}
 }
 return {kind,started:now,ends:now+spec.minutes*60000,finished:null,items:selected.map(p=>({id:p.id,account:selectedAccount(p.platform)})),reflection:""};
}
function sprintStatus(s,now=Date.now()){
 const end=Math.min(s.finished??s.ends,s.ends),rows=s.items.map(item=>{
  const p=pBy(item.id),r=p?rec(p,item.account):{};
  const completed=state.activity.some(a=>a.pid===item.id&&a.account===item.account&&a.type==="completed"&&a.timestamp>=s.started&&a.timestamp<=end);
  return {...item,p,done:!!completed};
 });
 return {rows,done:rows.filter(r=>r.done).length,running:!s.finished&&now<s.ends,remaining:Math.max(0,Math.ceil((s.ends-now)/1000))};
}
function clockText(seconds){const n=Math.max(0,seconds);return String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0")}
function sprintPage(){
 const s=state.sprint;
 if(!s)return head("Practice sprint","Simulate a focused coding session. Practice under a time budget; review your decisions afterward.")+'<div class="grid3 sprint-options">'+Object.entries(SPRINTS).map(([id,v])=>'<section class="panel sprint-card"><span class="eyebrow">'+v.minutes+' MINUTES</span><h2>'+esc(v.label)+'</h2><p class="small">'+v.count+' problems · '+esc(v.levels.join(" / "))+'</p>'+btn("Start sprint","start-sprint",'data-id="'+id+'"',"primary")+'</section>').join("")+'</div>';
 const r=sprintStatus(s),spec=SPRINTS[s.kind];
 return head(spec.label,"Your timer keeps running across views and reloads. Use the same selected profiles for this session.",btn("New sprint","reset-sprint","","ghost"))+'<section class="panel sprint-summary"><div><p class="eyebrow">'+(r.running?"TIME REMAINING":"SPRINT ENDED")+'</p><h2 id="sprint-clock">'+(r.running?clockText(r.remaining):"Finished")+'</h2></div><div><strong id="sprint-done">'+r.done+'/'+r.rows.length+' completed in session</strong>'+bar(pct(r.done,r.rows.length))+'</div>'+(r.running?btn("Finish sprint","finish-sprint","","primary"):"")+'</section><section class="panel"><div class="panel-head"><h2>Session challenges</h2><span class="tag">Curated problems</span></div>'+r.rows.map(row=>row.p?'<div class="session-item"><div class="row">'+statusIcon(row.p)+'<div><strong>'+esc(row.p.title)+'</strong><div class="small">'+esc(tBy(row.p.topic)?.title||"")+' · '+(row.done?"Completed during sprint":"Not yet completed in sprint")+'</div></div></div>'+difficulty(row.p)+btn("Open","sprint-problem",'data-id="'+esc(row.p.id)+'"',"sm ghost")+'</div>':"").join("")+'</section><section class="panel" style="margin-top:18px"><div class="panel-head"><h2>Post-sprint reflection</h2></div><label class="small" for="sprint-reflection">Which patterns were difficult? What will you re-solve?</label><textarea id="sprint-reflection" placeholder="Write a short reflection…">'+esc(s.reflection)+'</textarea></section>';
}
function tickSprint(){
 const el=$("#sprint-clock");if(!el||!state.sprint)return;
 const r=sprintStatus(state.sprint);if(r.running)el.textContent=clockText(r.remaining);
 else if(el.textContent!=="Finished"){render();toast("Sprint timer ended. Review your session.");}
}
function achievements(){
 const j=journey();
 return head("Milestones","Earn milestones by practicing, passing checkpoints and mastering curriculum modules.")+'<section class="panel level-summary"><div><p class="eyebrow">LEVEL '+j.level+'</p><h2>'+j.xp+' XP earned</h2><p class="small">Easy 10 · Medium 20 · Hard 35 · checkpoint 25</p></div><div>'+bar(j.levelPct)+'<p class="small">'+(100-j.levelPct)+' XP to level '+(j.level+1)+'</p></div></section><div class="achievement-grid">'+getBadges().map(([title,desc,earned,mark])=>'<article class="panel award '+(earned?"earned":"")+'"><span class="award-mark">'+mark+'</span><div><h3>'+esc(title)+'</h3><p class="small">'+esc(desc)+'</p></div><span class="tag">'+(earned?"Earned":"Not yet")+'</span></article>').join("")+'</div><p class="small" style="margin-top:18px">XP and completion reflect the selected profiles. Local streak measures all workspace activity; platform streaks are separate.</p>';
}
function topicCard(t,i){
  const c=roadmapCount(t),focus=state.focus.includes(t.id);
  return '<article class="panel topic-card"><div class="row between"><span class="topic-number">'+String(i+1).padStart(2,"0")+'</span><div class="topic-controls"><button data-action="focus-topic" data-id="'+esc(t.id)+'" title="'+(focus?"Remove focus":"Prioritize topic")+'" aria-label="'+(focus?"Remove focus":"Prioritize topic")+'">'+(focus?"★":"☆")+'</button><button data-action="move-topic" data-dir="-1" data-id="'+esc(t.id)+'" title="Move earlier" aria-label="Move earlier">↑</button><button data-action="move-topic" data-dir="1" data-id="'+esc(t.id)+'" title="Move later" aria-label="Move later">↓</button></div></div><div><h3>'+esc(t.title)+'</h3><p>'+esc(t.subtitle)+'</p></div>'+bar(pct(c.done,c.total))+'<div class="progress-meta"><span>'+c.done+' of '+c.total+' complete</span>'+btn("Study","open-topic",'data-id="'+esc(t.id)+'"',"sm ghost")+'</div></article>';
}
function roadmap(){
 const j=journey(),custom=state.order.length>0;
 return head("Your learning path","Learn, practice and pass checkpoints. All chapters stay open so you can revisit any topic.",btn("Personalize","nav",'data-view="settings"',"ghost"))+
 '<div class="journey-overview panel"><div><p class="eyebrow">YOUR PATH</p><h2>'+j.cleared+' of '+topics().length+' modules cleared</h2><p class="small">Clear a module with its checkpoint and 60% of curated practice, including a non-easy task where available. Mastery requires every curated problem.</p>'+bar(pct(j.cleared,topics().length))+'</div><div class="journey-score"><strong>'+j.mastered+'</strong><span>mastered</span></div></div><div class="stage-nav" aria-label="Filter chapters"><button class="chip '+(stageFilter==="all"?"active":"")+'" data-action="stage-filter" data-id="all">All chapters</button>'+j.stageRows.map((x,i)=>'<button class="chip '+(stageFilter===x.id?"active":"")+'" data-action="stage-filter" data-id="'+x.id+'">'+(i+1)+'. '+esc(x.name)+'</button>').join("")+'</div><div class="journey-layout"><div class="journey-map">'+j.stageRows.map((s,i)=>stageMap(s,i,j)).join("")+'</div><aside class="journey-aside stack"><section class="panel"><h3>Next milestone</h3><p class="muted small">'+esc(j.current?.title||"All chapters cleared")+'</p>'+(j.current?btn("Continue →","open-topic",'data-id="'+esc(j.current.id)+'"',"primary"):"")+'</section><section class="panel"><h3>Checkpoint map</h3>'+j.stageRows.map((s,i)=>'<div class="stage-mini"><span class="'+(s.cleared===s.total?"done":"")+'">'+(i+1)+'</span><div><strong>'+esc(s.name)+'</strong>'+bar(pct(s.cleared,s.total))+'</div><small>'+s.cleared+'/'+s.total+'</small></div>').join("")+'</section><section class="panel"><h3>Practice order</h3><p class="small">Star a topic for your daily queue, or personalize the order separately from the learning path.</p>'+btn("Edit order","custom-order","","sm ghost")+'</section></aside></div>'+(custom?'<div class="small muted">Custom daily practice order enabled. '+btn("Reset order","reset-order","","sm ghost")+'</div>':"");
}
function problemRow(p){
  const r=rec(p);
  return '<div class="problem-row">'+statusIcon(p)+'<div class="stack gap6"><button class="problem-title" data-action="open-problem" data-id="'+esc(p.id)+'">'+esc(p.title)+'</button><span class="tiny">'+esc(tBy(p.topic)?.title||"Custom")+(r.source&&r.status==="solved"?" · "+(r.source==="codeforces"?"CF API verdict":r.source==="local"?"Local tests":r.source==="import"?"Imported":"Self-reported"):"")+'</span></div>'+difficulty(p)+'<span class="platform hide-small">'+platformIcon(p.platform)+esc(platformName(p.platform))+'</span><span class="small hide-small">'+(r.status==="solved"?"Complete":r.status==="attempted"?"Attempted":"New")+'</span><button class="star '+(state.bookmarks.includes(p.id)?"active":"")+'" data-action="bookmark" data-id="'+esc(p.id)+'" aria-label="'+(state.bookmarks.includes(p.id)?"Remove bookmark":"Bookmark")+'">'+(state.bookmarks.includes(p.id)?"★":"☆")+'</button></div>';
}
const problemHeader='<div class="problem-row problem-header"><span></span><span>Problem</span><span>Level</span><span class="hide-small">Platform</span><span class="hide-small">Progress</span><span></span></div>';
function topicPage(){
 const t=tBy(topicId);if(!t)return roadmap();const ps=allProblems().filter(p=>p.topic===t.id),m=moduleProgress(t),remaining=ps.find(p=>!solved(p));
 return head(t.title,t.subtitle,btn("← Learning path","nav",'data-view="roadmap"',"ghost"))+'<div class="topic-intro"><div><p class="eyebrow">'+esc(stageLabel(t))+' · '+(m.mastered?"Mastered":m.clear?"Cleared":"In progress")+'</p><h2>Understand the pattern.</h2><p>'+esc(t.lesson)+'</p><p class="small"><b>Try:</b> '+esc(t.exercise)+'</p><div class="row wrap">'+(remaining?btn("Start practice →","open-problem",'data-id="'+esc(remaining.id)+'"',"primary"):"")+btn("Concept checkpoint ↓","jump-checkpoint","","ghost")+'</div></div><div class="topic-objectives"><span>MODULE PROGRESS</span><strong>'+pct(m.done,m.total)+'%</strong>'+bar(pct(m.done,m.total))+'<p class="small">'+m.done+'/'+m.total+' curated problems · '+(m.quiz?"Checkpoint passed":"Checkpoint pending")+'</p><div class="objective '+(m.practice?"done":"")+'">'+(m.practice?"✓":"○")+' Practice requirement</div><div class="objective '+(m.quiz?"done":"")+'">'+(m.quiz?"✓":"○")+' Concept checkpoint</div><div class="objective '+(m.mastered?"done":"")+'">'+(m.mastered?"✓":"○")+' Mastery: every curated task</div></div></div><div class="stack gap20"><section class="panel"><div class="panel-head"><div><h2>Practice sequence</h2><p>Original drill → easier practice → challenges</p></div>'+btn(state.focus.includes(t.id)?"★ Prioritized":"☆ Prioritize","focus-topic",'data-id="'+esc(t.id)+'"',"sm ghost")+'</div>'+problemHeader+ps.map(problemRow).join("")+'</section>'+checkpointCard(t)+'</div>';
}
function options(values,selected){return values.map(([v,l])=>'<option value="'+esc(v)+'" '+(v===selected?"selected":"")+'>'+esc(l)+'</option>').join("");}
function matches(p){
  return (filter.query.trim()===""||[p.title,p.id,tBy(p.topic)?.title,platformName(p.platform)].join(" ").toLowerCase().includes(filter.query.trim().toLowerCase()))&&
  (filter.topic==="all"||p.topic===filter.topic)&&(filter.platform==="all"||p.platform===filter.platform)&&(filter.difficulty==="all"||p.difficulty===filter.difficulty)&&
  (filter.status==="all"||filter.status==="bookmarked"&&state.bookmarks.includes(p.id)||filter.status===recordStatus(p));
}
function bankResults(){
  let ps=allProblems().filter(matches),limit=20,pages=Math.max(1,Math.ceil(ps.length/limit));page=Math.min(page,pages);
  return '<div class="row between" style="margin-bottom:12px"><span class="small">'+ps.length+' matching problems</span><span class="tiny">Page '+page+' of '+pages+'</span></div>'+problemHeader+(ps.length?ps.slice((page-1)*limit,page*limit).map(problemRow).join(""):'<div class="empty"><h3>No matching problems</h3><p>Try a different search or filter.</p></div>')+'<div class="row between" style="margin-top:15px">'+btn("Previous","page",'data-dir="-1" '+(page===1?"disabled":""),"sm ghost")+btn("Next","page",'data-dir="1" '+(page===pages?"disabled":""),"sm ghost")+'</div>';
}
function bank(){
  return head("Problem bank","Choose a platform, topic or difficulty. Keep the official statement on its original site.",btn("Add problem","add-problem","","primary"))+
  '<section class="panel"><div class="filters"><input id="problem-search" class="search" placeholder="Search problems or patterns…" aria-label="Search problems" value="'+esc(filter.query)+'"><select data-filter="topic" aria-label="Topic">'+options([["all","All topics"],...topics().map(t=>[t.id,t.title])],filter.topic)+'</select><select data-filter="platform" aria-label="Platform">'+options([["all","All platforms"],...Object.entries(PLATFORMS).map(([k,v])=>[k,v.label])],filter.platform)+'</select><select data-filter="difficulty" aria-label="Difficulty">'+options([["all","Any difficulty"],["Easy","Easy"],["Medium","Medium"],["Hard","Hard"]],filter.difficulty)+'</select><select data-filter="status" aria-label="Status">'+options([["all","Any status"],["new","New"],["attempted","Attempted"],["solved","Completed"],["bookmarked","Bookmarked"]],filter.status)+'</select></div><div id="bank-results">'+bankResults()+'</div></section>';
}
function review(){
  const due=reviewDue(),scheduled=allProblems().filter(p=>rec(p).due>Date.now()).sort((a,b)=>rec(a).due-rec(b).due);
  const item=p=>'<div class="review-item"><div class="row">'+statusIcon(p)+'<div><button class="problem-title" data-action="open-problem" data-id="'+esc(p.id)+'">'+esc(p.title)+'</button><div class="small">'+esc(tBy(p.topic)?.title||"Custom")+' · '+esc(rec(p).confidence||"medium")+' confidence</div></div></div><span class="small">'+esc(humanDate(rec(p).due))+'</span>'+btn("Review","open-problem",'data-id="'+esc(p.id)+'"',"sm")+'</div>';
  return head("Review queue","Revisit weak patterns before they fade. Confidence schedules the next review at 1, 3, or 7 days.")+
  '<div class="grid2"><section class="panel"><div class="panel-head"><h2>Due now</h2><span class="tag local">'+due.length+'</span></div>'+(due.length?due.map(item).join(""):'<div class="empty"><h3>No reviews due</h3><p>Practice, record a confidence level, and your next review will appear here.</p>'+btn("Browse problems","nav",'data-view="bank"',"primary")+'</div>')+'</section><section class="panel"><div class="panel-head"><h2>Upcoming</h2><span class="tag">'+scheduled.length+'</span></div>'+(scheduled.length?scheduled.map(item).join(""):'<div class="empty"><h3>No scheduled reviews</h3><p>Complete or attempt a problem to create a review schedule.</p></div>')+'</section></div>';
}
function draftKey(p,lang=activeLanguage){return key(p)+"|"+lang;}
function starter(p,lang){
  if(p.starter?.[lang])return p.starter[lang];
  return {python:"# Draft your solution here.\n# Use the official platform's required signature.\n",javascript:"// Draft your solution here.\n// Use the official platform's required signature.\n",java:"// Draft your solution here.\n// Use the official platform's required signature.\n",cpp:"// Draft your solution here.\n// Use the official platform's required signature.\n",c:"/* Draft your solution here. Use the official signature. */\n"}[lang]||"";
}
function editorCode(p){return state.drafts[draftKey(p)]??starter(p,activeLanguage);}
function testDisplay(p){
  if(result?.error)return '<div class="notice">'+esc(result.error)+'</div>';
  if(result?.cases)return '<div class="row between"><strong class="'+(result.passed===result.total?"ok":"warn")+'">'+result.passed+' / '+result.total+' cases passed</strong><span class="small">Local test result</span></div>'+result.cases.map(c=>'<div class="case"><div class="row between"><strong>Case '+c.case+'</strong><span class="'+(c.passed?"ok":"bad")+'">'+(c.passed?"Pass":"Fail")+'</span></div><p>Arguments: '+esc(JSON.stringify(c.args))+'</p><p>Expected: '+esc(JSON.stringify(c.expected))+'</p><p>Actual: '+esc(JSON.stringify(c.actual))+'</p>'+(c.error?'<p class="bad">'+esc(c.error)+'</p>':"")+'</div>').join("");
  if(p.tests)return p.tests.map((c,i)=>'<div class="case"><strong>Case '+(i+1)+'</strong><p>Arguments: '+esc(JSON.stringify(c.args))+'</p><p>Expected: '+esc(JSON.stringify(c.expected))+'</p></div>').join("");
  return '<p class="small">Platform tests and official verdicts are available on the linked problem page.</p>';
}
function problemPage(){
  const p=pBy(problemId);if(!p)return bank();
  const r=rec(p),local=p.platform==="local",url=safeUrl(p.url,p.platform),langs=local?[["python","Python"],["javascript","JavaScript"]]:[["python","Python"],["javascript","JavaScript"],["java","Java"],["cpp","C++"],["c","C"]];
  const code=editorCode(p);
  const notes=state.notes[key(p)]||"";
  return head(p.title,(tBy(p.topic)?.title||"Custom")+" · "+platformName(p.platform)+" · "+accountLabel(p),btn("Problem bank","nav",'data-view="bank"',"ghost"))+
  (local?'':'<div class="row wrap" style="margin-bottom:14px"><label class="small" for="workspace-account">Active '+esc(platformName(p.platform))+' profile</label><select id="workspace-account" style="width:auto;min-width:180px">'+options([['','Unlinked practice'],...state.accounts.filter(a=>a.platform===p.platform).map(a=>[a.id,a.handle])],state.active[p.platform]||'')+'</select></div>')+'<div class="workspace"><section class="panel"><header class="work-head"><div class="row">'+platformIcon(p.platform)+difficulty(p)+'<span class="tag">'+(r.status==="solved"?"Complete":r.status==="attempted"?"Attempted":"Not started")+'</span></div><button class="star '+(state.bookmarks.includes(p.id)?"active":"")+'" data-action="bookmark" data-id="'+esc(p.id)+'" aria-label="Toggle bookmark">'+(state.bookmarks.includes(p.id)?"★":"☆")+'</button></header><div class="work-body"><div class="stack gap6"><h3>'+(local?"Exercise":"Official problem statement")+'</h3><p class="muted">'+esc(local?p.statement:"Read the complete problem, input format and constraints on "+platformName(p.platform)+". Your local draft and guided practice stay here.")+'</p>'+(local?'<span class="code-sample">solve('+esc(p.args)+')</span>':url?'<a class="btn primary" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Open official problem</a>':'')+'</div>'+
  '<div class="lesson"><h3>The pattern</h3><p>'+esc(tBy(p.topic)?.lesson||"Read the constraints, build a baseline, then optimize.")+'</p></div><div class="stack gap10"><div class="row between"><h3>Guided hints</h3><span class="small">'+hintCount+'/'+p.hints.length+' revealed</span></div>'+p.hints.map((h,i)=>'<div class="hint-step '+(i>=hintCount?"locked":"")+'"><span class="number">'+(i+1)+'</span><div><strong>'+["Think about the invariant","Build the approach","Analyze & verify"][i]+'</strong><p>'+esc(i<hintCount?h:"Reveal when you’re ready.")+'</p></div></div>').join("")+
  (hintCount<p.hints.length?btn("Reveal next hint","reveal-hint","","ghost"):local?btn("Show reference solution","show-solution","","ghost"):"")+'</div><div class="form-row"><label for="notes">My reasoning and mistakes</label><textarea id="notes" placeholder="What did I miss? What invariant made the solution work?">'+esc(notes)+'</textarea><span class="tiny">Saved automatically to this problem and selected account.</span></div></div></section>'+
  '<section class="panel"><header class="work-head"><h3>Solution workspace</h3><span class="tag local">Local draft</span></header><div class="editor-toolbar"><select id="language" aria-label="Programming language">'+options(langs,activeLanguage)+'</select><div class="row">'+btn("Reset","reset-draft","","sm ghost")+btn("Copy","copy-code","","sm ghost")+'</div></div><div class="editor-area"><div class="line-numbers" id="line-numbers">'+Array.from({length:Math.max(15,code.split("\n").length)},(_,i)=>i+1).join("<br>")+'</div><textarea class="code-editor" id="editor" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Code editor" aria-describedby="editor-help">'+esc(code)+'</textarea></div><div class="editor-footer"><span class="small" id="draft-status">Auto-saved locally</span><span class="sr-only" id="editor-help">Tab inserts spaces. Shift+Tab moves focus out of the editor.</span><div class="row">'+(local?btn("Run tests","run-tests","","primary"):(url?'<a class="btn primary" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Submit on '+esc(platformName(p.platform))+'</a>':""))+'</div></div>'+
  '<div class="test-cases" id="test-output"><h3>'+(local?"Test cases":"Official-site handoff")+'</h3>'+testDisplay(p)+'</div><div class="work-body" style="border-top:1px solid var(--line)">'+(local&&!config.runner?'<div class="notice">Local runner is disabled. Start the app with <code>--enable-runner</code> to execute your own trusted Python or JavaScript code.</div>':!local?'<div class="notice">Copy your draft and submit it on the official site. Only a platform-accepted submission counts toward its streak. Local completion is self-reported.</div>':'')+
  '<div class="stack gap10"><h3>Log your practice</h3><p class="small">Choose a confidence level to schedule a review. Mark platform completion only after checking the official verdict.</p><div class="confidence">'+[["low","Low · 1d"],["medium","Okay · 3d"],["high","Strong · 7d"]].map(([v,l])=>btn(l,"log-progress",'data-confidence="'+v+'" data-status="attempted"',"sm ghost")).join("")+'</div><div class="row wrap">'+btn(local?"Mark solved (self-reported)":"Record accepted (self-reported)","log-progress",'data-confidence="medium" data-status="solved"',"primary")+btn("Schedule confident review","log-progress",'data-confidence="high" data-status="attempted"',"ghost")+'</div>'+(r.due?'<p class="small">Next review: '+esc(humanDate(r.due))+'</p>':'')+'</div></div></section></div>';
}
function accountCounts(a){
  const records=Object.entries(state.records).filter(([k])=>k.startsWith(a.id+"|"));
  return {solved:records.filter(([,r])=>r.status==="solved").length,attempted:records.filter(([,r])=>r.status==="attempted").length,verified:records.filter(([,r])=>r.source==="codeforces"&&r.status==="solved").length};
}
function accounts(){
  return head("Connected accounts","Link more than one handle per platform. Practice with an active account, without mixing records.",btn("Add account","add-account","","primary"))+
  '<div class="notice" style="margin-bottom:18px"><b>Connection model:</b> Codeforces can import public verdicts using its official API. LeetCode, CodeChef, GeeksforGeeks and AtCoder use profile links and user-entered/imported records; this app never requests credentials or modifies external accounts.</div>'+
  '<div class="grid3 account-grid">'+(state.accounts.length?state.accounts.map(a=>{
    const c=accountCounts(a),active=state.active[a.platform]===a.id;
    return '<article class="panel account-card"><div class="account-head">'+platformIcon(a.platform)+'<div style="flex:1;overflow-wrap:anywhere"><h3>'+esc(a.handle)+'</h3><span class="small">'+esc(platformName(a.platform))+'</span></div><span class="tag '+(active?"local":"")+'">'+(active?"Active":"Linked")+'</span></div><div class="account-stats"><div><strong>'+c.solved+'</strong><span>Completed</span></div><div><strong>'+c.attempted+'</strong><span>Attempted</span></div></div><p class="connection-details">'+(a.platform==="codeforces"?c.verified+" verified accepted problems"+(a.lastSync?" · Last sync "+esc(humanDate(a.lastSync)):" · Not synced"):"Profile link · manual or imported verdicts")+'</p><div class="row wrap"><a class="btn sm ghost" href="'+esc(PLATFORMS[a.platform].profile(a.handle))+'" target="_blank" rel="noopener noreferrer">Open profile</a>'+(!active?btn("Set active","activate-account",'data-id="'+esc(a.id)+'"',"sm"): "")+(a.platform==="codeforces"?btn(syncing.has(a.id)?"Syncing…":"Sync history","sync-account",'data-id="'+esc(a.id)+'" '+(syncing.has(a.id)?"disabled":""),"sm primary"):"")+btn("Import results","import-results",'data-id="'+esc(a.id)+'"',"sm")+'</div><button class="btn sm ghost danger" data-action="remove-account" data-id="'+esc(a.id)+'">Remove profile</button></article>';
  }).join(""):'<div class="panel empty" style="grid-column:1/-1"><h3>Your accounts will appear here</h3><p>No sign-in tokens required. Add a handle to start organizing platform-specific progress.</p>'+btn("Add your first account","add-account","","primary")+'</div>')+'</div><section class="panel" style="margin-top:20px"><div class="panel-head"><h2>Integration guide</h2></div><div class="grid2">'+Object.entries(PLATFORMS).filter(([k])=>k!=="local").map(([k,v])=>'<div class="panel panel-flat"><div class="row">'+platformIcon(k)+'<h3>'+esc(v.label)+'</h3></div><div class="divider"></div><p class="small">'+(k==="codeforces"?"Official public API: import up to 1,000 latest submissions per sync, create problem references, and retain accepted verdict evidence. Submit through the platform.":"Link your handle, open native problem pages, submit while signed in there, then record or import your own results. No unsupported API or session cookie integration.")+'</p></div>').join("")+'</div></section>';
}
function settings(){
 return head("Personalize your forge","Your priorities, language and records stay on this computer unless you export them.",btn("Choose theme","themes","","ghost"))+'<section class="panel theme-settings"><div class="panel-head"><div><h2>Atmosphere</h2><p>Same workspace, different world.</p></div></div>'+themesPanel()+'</section>'+
 '<div class="grid2"><section class="panel"><div class="panel-head"><h2>Training preferences</h2></div><form class="stack" id="preferences"><div class="form-row"><label for="name">Display name</label><input id="name" name="name" maxlength="60" placeholder="Your name" value="'+esc(state.name)+'"></div><div class="form-row"><label for="goal">Daily problem goal</label><select id="goal" name="goal">'+options([1,2,3,4,5,6,7,8,9,10].map(n=>[String(n),n+" problems"]),String(state.goal))+'</select></div><div class="form-row"><label for="preferred-lang">Preferred language</label><select id="preferred-lang" name="language">'+options([["python","Python"],["javascript","JavaScript"],["java","Java"],["cpp","C++"],["c","C"]],state.language)+'</select></div><div class="form-row"><label>Priority topics</label><div class="chip-row">'+topics().map(t=>'<button type="button" class="chip '+(state.focus.includes(t.id)?"active":"")+'" data-action="focus-topic" data-id="'+esc(t.id)+'">'+esc(t.title)+'</button>').join("")+'</div></div><button class="btn primary" type="submit">Save preferences</button></form></section><section class="panel"><div class="panel-head"><h2>Local data and runtime</h2></div><div class="stack"><p class="muted">Progress, notes, drafts and linked handles live in your browser local storage on this exact localhost origin.</p><div class="row between"><span>Python/JavaScript runner</span><span class="tag '+(config.runner?"local":"")+'">'+(config.runner?"Enabled":"Disabled")+'</span></div><div class="row between"><span>Node.js detected</span><span class="tag">'+(config.node?"Yes":"No")+'</span></div><p class="small">The optional runner is not sandboxed. Execute only your own trusted code. Standard operation requires Python 3.10+; JavaScript tests also require Node.js.</p><div class="divider"></div>'+btn("Export full backup","export-backup","","primary")+btn("Import full backup","import-backup","","ghost")+'<p class="small">Use backups to move workspaces between computers or browsers. Import replaces the current workspace only after confirmation.</p>'+btn("Reset local data","reset-data","","danger")+'</div></section></div>';
}
function modalHtml(){
  if(!modal)return "";
  let title="",body="";
  if(modal.type==="themes"){title="Choose your atmosphere";body=themesPanel()+'<p class="small">Original seasonal and cinema-inspired palettes. Your training data stays the same.</p>';
  }else if(modal.type==="order"){title="Personalize daily practice";body='<p class="small">Move topics earlier or later. Priority stars are consulted first.</p><div class="order-list">'+orderedTopics().map((t,i)=>'<div class="order-row"><strong>'+esc(t.title)+'</strong>'+btn("↑","move-topic",'data-id="'+esc(t.id)+'" data-dir="-1" '+(i===0?"disabled":""),"sm ghost")+btn("↓","move-topic",'data-id="'+esc(t.id)+'" data-dir="1" '+(i===topics().length-1?"disabled":""),"sm ghost")+'</div>').join("")+'</div>'+btn("Reset order","reset-order","","ghost");
  }else if(modal.type==="account"){
    title="Link a coding profile";body='<form id="account-form" class="stack"><div class="form-row"><label for="platform">Platform</label><select id="platform" name="platform">'+options(Object.entries(PLATFORMS).filter(([k])=>k!=="local").map(([k,v])=>[k,v.label]),"leetcode")+'</select></div><div class="form-row"><label for="handle">Account handle</label><input required id="handle" name="handle" maxlength="80" placeholder="e.g. your_username"></div><p class="small">Use a public profile handle, not a password, token or session cookie. This links a profile for tracking; it does not authenticate you on that platform.</p><button type="submit" class="btn primary">Link profile</button></form>';
  }else if(modal.type==="problem"){
    title="Add a platform problem";body='<form id="custom-form" class="stack"><div class="form-row"><label for="custom-title">Problem title</label><input id="custom-title" name="title" required maxlength="100"></div><div class="grid2"><div class="form-row"><label>Platform</label><select name="platform">'+options(Object.entries(PLATFORMS).filter(([k])=>k!=="local").map(([k,v])=>[k,v.label]),"leetcode")+'</select></div><div class="form-row"><label>Difficulty</label><select name="difficulty">'+options([["Easy","Easy"],["Medium","Medium"],["Hard","Hard"]],"Medium")+'</select></div></div><div class="form-row"><label>Topic</label><select name="topic">'+options(topics().map(t=>[t.id,t.title]),"arrays")+'</select></div><div class="form-row"><label for="custom-url">Official problem URL</label><input id="custom-url" type="url" name="url" required placeholder="https://..."></div><div class="form-row"><label for="custom-hints">Your own hints (one per line, optional)</label><textarea id="custom-hints" name="hints" placeholder="Think about the constraints…"></textarea></div><button type="submit" class="btn primary">Add to roadmap</button></form>';
  }else if(modal.type==="import-results"){
    let a=state.accounts.find(a=>a.id===modal.id);title="Import results · "+a.handle;body='<form id="import-results-form" class="stack"><p class="muted">Paste JSON or CSV of your own submission records, or select a local file. Required columns: title, url, verdict. Optional: timestamp, submissionId. Imported verdicts are self-supplied, not independently verified.</p><pre class="code-sample">'+esc(JSON.stringify([{title:"Example problem",url:allProblems().find(p=>p.platform===a.platform)?.url||"https://example.invalid/",verdict:"Accepted",timestamp:"2026-01-01T12:00:00Z"}],null,2))+'</pre><div class="form-row"><label for="import-json">JSON or CSV</label><textarea id="import-json" name="json" placeholder="Paste JSON or CSV…"></textarea><label for="result-file">Or choose a local export</label><input id="result-file" name="file" type="file" accept=".json,.csv,application/json,text/csv"></div><button type="submit" class="btn primary">Import results</button></form>';
  }else if(modal.type==="solution"){
    let p=pBy(problemId);title="Reference solution";body='<div class="stack"><p class="muted">Try explaining why each step works before reading the implementation.</p><pre class="code-sample">'+esc(p.solution[activeLanguage])+'</pre>'+btn("Copy reference code","copy-reference","","ghost")+'</div>';
  }else if(modal.type==="backup"){
    title="Import a workspace backup";body='<form id="backup-form" class="stack"><p class="notice">This replaces your current local data. Export a backup first if you want to preserve it.</p><input name="file" type="file" accept=".json,application/json" required><label class="checkbox-line"><input type="checkbox" name="confirm" required> I understand this replaces current data.</label><button type="submit" class="btn primary">Restore backup</button></form>';
  }
  return '<div class="modal-backdrop" id="modal-backdrop"><section role="dialog" aria-modal="true" aria-label="'+esc(title)+'" class="modal"><header><h2>'+esc(title)+'</h2><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button></header>'+body+'</section></div>';
}
function render(){
  let body;
  switch(view){case"roadmap":body=roadmap();break;case"topic":body=topicPage();break;case"bank":body=bank();break;case"problem":body=problemPage();break;case"review":body=review();break;case"accounts":body=accounts();break;case"achievements":body=achievements();break;case"sprint":body=sprintPage();break;case"settings":body=settings();break;default:body=dashboard();}
  document.documentElement.dataset.theme=themeKey();
  $("#app").innerHTML='<div class="shell">'+nav()+'<main class="main">'+topbar()+'<div class="content">'+body+'</div></main></div>'+modalHtml();
  if(modal){const first=$(".modal input, .modal select, .modal textarea, .modal button");first?.focus();}
}
async function api(path,data){
  const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  const out=await r.json();if(!r.ok)throw new Error(out.error||"Request failed.");return out;
}
function accountId(platform,handle){return platform+":"+handle.toLowerCase();}
function customId(platform,url){let u=new URL(url);return platform+":custom:"+u.pathname.replace(/\/$/,"").toLowerCase();}
function problemUrl(url,platform){
 const safe=safeUrl(url,platform);if(!safe)return "";const u=new URL(safe),path=u.pathname;
 const patterns={leetcode:/^\/problems\/[a-z0-9-]+(?:\/|$)/i,codeforces:/^\/(?:problemset\/problem\/\d+\/[A-Z][A-Z0-9]*|contest\/\d+\/problem\/[A-Z][A-Z0-9]*)(?:\/|$)/i,codechef:/^\/problems\/[A-Z0-9_-]+(?:\/|$)/i,gfg:/^\/problems\/[a-z0-9_-]+(?:\/|$)/i,atcoder:/^\/contests\/[a-z0-9_-]+\/tasks\/[a-z0-9_-]+(?:\/|$)/i};
 if(!patterns[platform]?.test(path))return "";
 return u.origin+u.pathname;
}
function normalizedUrl(url,platform){
  const safe=safeUrl(url,platform);if(!safe)return "";
  let u=new URL(safe),path=u.pathname.replace(/\/$/,"").toLowerCase();if(platform==="codeforces"){const m=path.match(/^\/contest\/(\d+)\/problem\/([a-z0-9]+)$/);if(m)path="/problemset/problem/"+m[1]+"/"+m[2];}if(platform==="leetcode"){const m=path.match(/^\/problems\/([a-z0-9-]+)/);if(m)path="/problems/"+m[1];}return (platform==="gfg"?"geeksforgeeks.org":u.hostname.replace(/^www\./,""))+path;
}
function reconcileCatalog(){
 const duplicates=state.custom.filter(c=>catalog.problems.some(p=>p.platform===c.platform&&normalizedUrl(p.url,p.platform)===normalizedUrl(c.url,c.platform)));
 if(!duplicates.length)return;
 for(const c of duplicates){
  const p=catalog.problems.find(p=>p.platform===c.platform&&normalizedUrl(p.url,p.platform)===normalizedUrl(c.url,c.platform));
  const suffix="|"+c.id;
  for(const [k,r] of Object.entries(state.records))if(k.endsWith(suffix)){
   const target=k.slice(0,-suffix.length)+"|"+p.id,prior=state.records[target];
   if(!prior||r.status==="solved"&&prior.status!=="solved"||r.status===prior.status&&r.last>prior.last){state.records[target]={...r};}
  }
  for(const [k,v] of Object.entries(state.notes))if(k.endsWith(suffix)){const target=k.slice(0,-suffix.length)+"|"+p.id;if(!Object.hasOwn(state.notes,target))state.notes[target]=v;}
  for(const [k,v] of Object.entries(state.drafts)){const n=k.lastIndexOf("|"),prefix=k.slice(0,n);if(prefix.endsWith(suffix)){const target=prefix.slice(0,-suffix.length)+"|"+p.id+k.slice(n);if(!Object.hasOwn(state.drafts,target))state.drafts[target]=v;}}
  state.bookmarks=Array.from(new Set(state.bookmarks.map(id=>id===c.id?p.id:id)));
  for(const a of state.activity)if(a.pid===c.id)a.pid=p.id;
 }
 state.custom=state.custom.filter(c=>!duplicates.includes(c));save();
}
function findOrCreateImported(a,item){
  const url=problemUrl(item.url,a.platform);if(!url)throw new Error("Invalid official URL: "+item.url);
  let existing=allProblems().find(p=>p.platform===a.platform&&normalizedUrl(p.url,p.platform)===normalizedUrl(url,a.platform));
  // Codeforces official URLs may also use /contest/<id>/problem/<index>.
  if(!existing&&a.platform==="codeforces"&&item.problemId)existing=pBy("codeforces:"+item.problemId);
  if(existing)return existing;
  const tags=Array.isArray(item.tags)?item.tags:[],t=tags.includes("graphs")?"graphs":tags.includes("dp")?"dp":tags.includes("greedy")?"greedy":tags.includes("binary search")?"search":tags.includes("sortings")?"sort":tags.includes("strings")?"strings":tags.includes("trees")?"trees":tags.includes("data structures")?"arrays":"mixed";
  const p={id:customId(a.platform,url),platform:a.platform,url,title:String(item.title||"Imported problem").slice(0,100),topic:t,difficulty:Number(item.rating)>=1900?"Hard":Number(item.rating)>=1300?"Medium":"Easy",hints:["Read the input constraints and identify a baseline.","Look for repeated computation and a suitable data structure.","Explain correctness and complexity; test boundary cases."]};
  state.custom.push(p);return p;
}
function importResults(a,items,verified=false){
  if(!a||!PLATFORMS[a.platform]?.profile||verified&&a.platform!=="codeforces")throw new Error("Invalid import account.");
  if(!Array.isArray(items)||items.length>1000)throw new Error("Expected an array of at most 1,000 results.");
  // Validate every row before modifying any state.
  const validated=items.map(item=>{
    if(!item||typeof item!=="object"||typeof item.title!=="string"||!problemUrl(item.url,a.platform)||typeof item.verdict!=="string"||item.title.length>500||item.verdict.length>100||item.submissionId!=null&&!["string","number"].includes(typeof item.submissionId))throw new Error("Every record requires title, valid official URL and verdict.");
    let timestamp=typeof item.timestamp==="number"?(item.timestamp<1e12?item.timestamp*1000:item.timestamp):item.timestamp?Date.parse(item.timestamp):Date.now();
    if(!Number.isFinite(timestamp)||timestamp<0||timestamp>Date.now()+86400000)throw new Error("Invalid submission timestamp.");
    return {...item,timestamp};
  });
  let accepted=0,newCount=0;
  for(const item of validated.sort((a,b)=>a.timestamp-b.timestamp)){
    const p=findOrCreateImported(a,item),ok=["ok","accepted","ac"].includes(item.verdict.toLowerCase().trim());
    const verdict=item.verdict.toLowerCase().trim(),fingerprint=a.id+"|"+(verified?"verified|":"import|")+(item.submissionId?String(item.submissionId)+"|"+verdict:p.id+"|"+verdict+"|"+item.timestamp);
    if(state.imports[fingerprint])continue;
    state.imports[fingerprint]=true;newCount++;
    if(ok)accepted++;
    const old=rec(p,a.id);
    // Historical attempts must not erase an accepted verdict or postpone a more recent review.
    if(!old.last||item.timestamp>=old.last||ok&&old.status!=="solved"){
      const source=verified?"codeforces":"import";
      updateRecord(p,ok?"solved":"attempted",source,"medium",item.timestamp,a.id,item.submissionId||"");
    }else if(ok&&verified&&old.status==="solved"&&old.source!=="codeforces"){
      state.records[key(p,a.id)]={...old,source:"codeforces",submissionId:item.submissionId||""};
    }
    // Import records once for heatmap, even if an earlier record already marked the problem.
    const activity=state.activity.find(x=>x.account===a.id&&x.pid===p.id&&x.timestamp===item.timestamp);if(!activity)state.activity.push({account:a.id,pid:p.id,platform:p.platform,type:ok?"completed":"attempt",timestamp:item.timestamp});else if(ok)activity.type="completed";
  }
  if(state.activity.length>10000)state.activity=state.activity.slice(-10000);save();return {newCount,accepted};
}
function parseResultInput(text){
 const raw=text.replace(/^﻿/,"").trim();if(!raw||raw.length>1_000_000)throw Error("Provide JSON or CSV under 1 MB.");
 if(raw.startsWith("[")){return JSON.parse(raw);}
 const rows=[];let row=[],field="",quoted=false,closed=false;
 const pushField=()=>{row.push(field);field="";closed=false;};
 const pushRow=()=>{pushField();if(row.some(x=>x!==""))rows.push(row);row=[];};
 for(let i=0;i<raw.length;i++){const c=raw[i];
  if(quoted){if(c==='"'){if(raw[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;}
  else if(c===","||c==="\n"||c==="\r"){if(c===",")pushField();else{if(c==="\r"&&raw[i+1]==="\n")i++;pushRow();}}
  else if(c==='"'&&!field&&!closed)quoted=true;
  else if(closed||c==='"')throw Error("Malformed CSV quoting.");
  else field+=c;
 }
 if(quoted)throw Error("Unclosed CSV quote.");pushRow();
 const columns=rows.shift()?.map(x=>x.trim())||[];
 if(!["title","url","verdict"].every(k=>columns.includes(k))||new Set(columns).size!==columns.length||columns.some(k=>!["title","url","verdict","timestamp","submissionId","rating"].includes(k)))throw Error("CSV header must include title,url,verdict; optional timestamp,submissionId,rating.");
 return rows.map(r=>{if(r.length!==columns.length)throw Error("CSV row length does not match its header.");return Object.fromEntries(columns.map((k,i)=>[k,r[i]]));});
}
function downloadBackup(){
  const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download="dsa-forge-backup-"+dateKey()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function validateBackup(b){
  if(!b||b.version!==1||!Array.isArray(b.accounts)||!Array.isArray(b.custom)||!Array.isArray(b.activity)||!Array.isArray(b.order)||!Array.isArray(b.focus)||!Array.isArray(b.bookmarks)||!["records","drafts","notes","imports","active"].every(k=>b[k]&&typeof b[k]==="object"&&!Array.isArray(b[k])))throw new Error("Invalid Forge backup format.");
  if(!Number.isInteger(b.goal)||b.goal<1||b.goal>10||typeof b.name!=="string"||!["python","javascript","java","cpp","c"].includes(b.language))throw new Error("Invalid preference data.");
  if(!b.accounts.every(a=>a&&a.id===accountId(a.platform,String(a.handle))&&PLATFORMS[a.platform]?.profile&&typeof a.handle==="string"&&/^[A-Za-z0-9_.-]{1,80}$/.test(a.handle)))throw new Error("Invalid linked profiles.");
  if(!Object.entries(b.active).every(([platform,id])=>PLATFORMS[platform]?.profile&&typeof id==="string"&&(!id||b.accounts.some(a=>a.platform===platform&&a.id===id))))throw Error("Invalid active profiles.");
  if(!b.custom.every(p=>p&&typeof p.id==="string"&&typeof p.title==="string"&&safeUrl(p.url,p.platform)&&tBy(p.topic)&&["Easy","Medium","Hard"].includes(p.difficulty)&&Array.isArray(p.hints)&&p.hints.length===3&&p.hints.every(h=>typeof h==="string")))throw new Error("Invalid custom problems.");
  if(!b.activity.every(a=>a&&typeof a.pid==="string"&&Number.isFinite(a.timestamp)&&a.timestamp>=0&&a.timestamp<=Date.now()+86400000&&typeof a.account==="string"&&["attempt","completed"].includes(a.type)))throw new Error("Invalid activity records.");
  if(!Object.values(b.records).every(r=>r&&["attempted","solved"].includes(r.status)&&["self","local","import","codeforces"].includes(r.source)&&Number.isFinite(r.last)&&Number.isFinite(r.due)&&["low","medium","high"].includes(r.confidence)))throw new Error("Invalid problem records.");
  if(!Object.values(b.drafts).every(x=>typeof x==="string")||!Object.values(b.notes).every(x=>typeof x==="string")||!b.bookmarks.every(x=>typeof x==="string")||!b.order.every(x=>typeof x==="string")||!b.focus.every(x=>typeof x==="string"))throw new Error("Invalid workspace fields.");
  if(b.checkpoints!=null&&(!b.checkpoints||typeof b.checkpoints!=="object"||Array.isArray(b.checkpoints)||Object.entries(b.checkpoints).some(([id,r])=>!tBy(id)||!r||r.passed!==true||!Number.isFinite(r.at))))throw new Error("Invalid checkpoint records.");
  return {...defaults(),...b,theme:Object.hasOwn(THEMES,b.theme)?b.theme:"ember",checkpoints:b.checkpoints||{},sprint:b.sprint&&Object.hasOwn(SPRINTS,b.sprint.kind)&&Number.isFinite(b.sprint.started)&&Number.isFinite(b.sprint.ends)&&Array.isArray(b.sprint.items)&&b.sprint.items.length<=4&&b.sprint.items.every(x=>pBy(x.id)&&typeof x.account==="string")&&typeof b.sprint.reflection==="string"?b.sprint:null};
}
async function copyText(s){
  try{await navigator.clipboard.writeText(s);toast("Copied to clipboard.");}catch{const input=$("#editor");if(input){input.focus();input.select();toast("Select and copy using Ctrl+C / Cmd+C.");}else toast("Clipboard unavailable in this browser.");}
}
function handleAction(e){
  const el=e.target.closest("[data-action]");if(!el)return;
  const action=el.dataset.action,id=el.dataset.id;
  switch(action){
  case"nav":openView(el.dataset.view);break;
  case"themes":modal={type:"themes"};render();break;
  case"start-sprint":if(Object.hasOwn(SPRINTS,id)&&!state.sprint){state.sprint=createSprint(id);save();render();}break;
  case"reset-sprint":if(confirm("Replace the current sprint and its reflection? Your problem history is preserved.")){state.sprint=null;save();render();}break;
  case"finish-sprint":if(state.sprint&&!state.sprint.finished&&confirm("Finish this timed sprint now?")){state.sprint.finished=Date.now();save();render();}break;
  case"sprint-problem":{const item=state.sprint?.items.find(x=>x.id===id),p=pBy(id);if(!p||!item)break;if(p.platform!=="local"){const a=state.accounts.find(a=>a.id===item.account);if(item.account!=="unlinked:"+p.platform&&!a){toast("Relink the original profile to record this sprint result.");break;}state.active[p.platform]=a?.id||"";save();}openView("problem",id);break;}
  case"set-theme":if(Object.hasOwn(THEMES,id)){state.theme=id;save();render();toast(THEMES[id].label+" theme applied.");}break;
  case"stage-filter":if(id==="all"||stages().some(s=>s.id===id)){stageFilter=id;render();}break;
  case"custom-order":modal={type:"order"};render();break;
  case"jump-checkpoint":$("#checkpoint")?.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"});break;
  case"toggle-nav":navOpen=!navOpen;render();break;
  case"open-topic":openView("topic",id);break;
  case"open-problem":openView("problem",id);break;
  case"bookmark":state.bookmarks=state.bookmarks.includes(id)?state.bookmarks.filter(x=>x!==id):[...state.bookmarks,id];save();render();break;
  case"focus-topic":state.focus=state.focus.includes(id)?state.focus.filter(x=>x!==id):[...state.focus,id];save();if(view==="settings"){el.classList.toggle("active",state.focus.includes(id));}else render();break;
  case"move-topic":{let order=orderedTopics().map(t=>t.id),i=order.indexOf(id),j=i+Number(el.dataset.dir);if(j>=0&&j<order.length){[order[i],order[j]]=[order[j],order[i]];state.order=order;save();render();}break;}
  case"reset-order":state.order=[];save();render();break;
  case"page":page+=Number(el.dataset.dir);$("#bank-results").innerHTML=bankResults();break;
  case"add-account":modal={type:"account"};render();break;
  case"add-problem":modal={type:"problem"};render();break;
  case"close-modal":modal=null;render();break;
  case"import-results":modal={type:"import-results",id};render();break;
  case"activate-account":{let a=state.accounts.find(a=>a.id===id);if(a){state.active[a.platform]=a.id;save();render();toast("Active profile changed.");}break;}
  case"remove-account":{let a=state.accounts.find(a=>a.id===id);if(!a||!confirm("Remove this linked profile? Its records and drafts will be retained and restored if you link the same handle again."))break;state.accounts=state.accounts.filter(x=>x.id!==id);if(state.active[a.platform]===id)state.active[a.platform]=state.accounts.find(x=>x.platform===a.platform)?.id||"";save();render();break;}
  case"sync-account":{const a=state.accounts.find(x=>x.id===id);if(!a||a.platform!=="codeforces"||syncing.has(a.id))return;syncing.add(a.id);el.disabled=true;el.textContent="Syncing…";api("/api/codeforces/sync",{handle:a.handle}).then(out=>{if(!state.accounts.includes(a))return;const n=importResults(a,out.submissions,true);a.lastSync=Date.now();save();toast("Synced "+n.newCount+" new records, "+n.accepted+" accepted submissions.");}).catch(err=>toast(err.message)).finally(()=>{syncing.delete(a.id);if(view==="accounts")render();});break;}
  case"reveal-hint":hintCount=Math.min(hintCount+1,pBy(problemId).hints.length);render();break;
  case"show-solution":modal={type:"solution"};render();break;
  case"copy-reference":copyText(pBy(problemId).solution[activeLanguage]);break;
  case"copy-code":copyText(editorCode(pBy(problemId)));break;
  case"reset-draft":if(confirm("Reset this language draft?")){delete state.drafts[draftKey(pBy(problemId))];save();result=null;render();}break;
  case"log-progress":{const p=pBy(problemId),status=el.dataset.status;if(p.platform!=="local"&&status==="solved"&&!confirm("Record this as a self-reported completion? Confirm only if you have checked your accepted verdict on the official platform."))break;updateRecord(p,status,"self",el.dataset.confidence);render();toast("Practice logged · review scheduled.");break;}
  case"run-tests":{
    const p=pBy(problemId);if(!config.runner){toast("Restart server.py with --enable-runner to run your own trusted code.");break;}
    const pid=p.id,lang=activeLanguage,account=selectedAccount(p.platform),code=editorCode(p);el.disabled=true;el.textContent="Running…";$("#test-output").innerHTML='<h3>Running local tests…</h3>';
    api("/api/run",{problemId:pid,language:lang,code}).then(out=>{updateRecord(p,out.passed===out.total?"solved":"attempted","local","medium",Date.now(),account);if(view==="problem"&&problemId===pid&&activeLanguage===lang&&selectedAccount(p.platform)===account){result=out;render();}toast(out.passed+" / "+out.total+" local tests passed.");}).catch(err=>{if(view==="problem"&&problemId===pid){result={error:err.message};render();}toast(err.message);});break;}
  case"export-backup":downloadBackup();break;
  case"import-backup":modal={type:"backup"};render();break;
  case"reset-data":if(confirm("Erase all local accounts, drafts and progress? Export a backup first.")){state=defaults();save();openView("dashboard");toast("Workspace reset.");}break;
  }
}
document.addEventListener("click",handleAction);
document.addEventListener("click",e=>{if(e.target.id==="modal-backdrop"){modal=null;render();}});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&modal){modal=null;render();}else if(e.key==="Escape"&&navOpen){navOpen=false;render();}
  if(e.key==="Tab"&&!e.shiftKey&&e.target.id==="editor"){e.preventDefault();const t=e.target,start=t.selectionStart,end=t.selectionEnd;t.setRangeText("    ",start,end,"end");t.dispatchEvent(new Event("input",{bubbles:true}));}
});
document.addEventListener("input",e=>{
  if(e.target.id==="problem-search"){filter.query=e.target.value;page=1;$("#bank-results").innerHTML=bankResults();}
  if(e.target.id==="editor"&&view==="problem"){
    state.drafts[draftKey(pBy(problemId))]=e.target.value;save();
    const lines=Math.max(15,e.target.value.split("\n").length);$("#line-numbers").innerHTML=Array.from({length:lines},(_,i)=>i+1).join("<br>");
    $("#draft-status").textContent="Saved locally";
  }
  if(e.target.id==="sprint-reflection"&&state.sprint){state.sprint.reflection=e.target.value;save();}
  if(e.target.id==="notes"&&view==="problem"){state.notes[key(pBy(problemId))]=e.target.value;save();}
});
document.addEventListener("change",e=>{
  if(e.target.dataset.filter){filter[e.target.dataset.filter]=e.target.value;page=1;$("#bank-results").innerHTML=bankResults();}
  if(e.target.id==="language"&&view==="problem"){activeLanguage=e.target.value;result=null;render();}
  if(e.target.id==="workspace-account"&&view==="problem"){state.active[pBy(problemId).platform]=e.target.value;save();result=null;hintCount=0;render();toast("Practice profile changed.");}
});
document.addEventListener("scroll",e=>{if(e.target.id==="editor"){const lines=$("#line-numbers");if(lines)lines.scrollTop=e.target.scrollTop;}},true);
document.addEventListener("submit",async e=>{
  e.preventDefault();const f=e.target,fd=new FormData(f);
  try{
    if(f.id==="account-form"){
      const platform=fd.get("platform"),handle=String(fd.get("handle")).trim(),id=accountId(platform,handle);
      if(!PLATFORMS[platform]?.profile||!/^[A-Za-z0-9_.-]{1,80}$/.test(handle))throw new Error("Use a valid account handle (letters, numbers, dots, underscores or hyphens).");
      if(state.accounts.some(a=>a.id===id))throw new Error("This profile is already linked.");
      const wasUnlinked=!state.active[platform];
      state.accounts.push({id,platform,handle,created:Date.now()});state.active[platform]=id;
      // Don't silently assign unlinked practice to a named external account.
      save();modal=null;openView("accounts");toast("Profile linked. "+(wasUnlinked?"Previous unlinked practice remains separate.":"Account selected."));return;
    }
    if(f.id==="custom-form"){
      const title=String(fd.get("title")).trim(),platform=fd.get("platform"),url=problemUrl(fd.get("url"),platform);
      if(!title||!url||!tBy(fd.get("topic")))throw new Error("Enter a title and an official HTTPS problem URL for the selected platform.");
      if(allProblems().some(p=>p.platform===platform&&normalizedUrl(p.url,platform)===normalizedUrl(url,platform)))throw new Error("This problem is already in the bank.");
      const hints=String(fd.get("hints")).split("\n").map(x=>x.trim()).filter(Boolean).slice(0,3);
      while(hints.length<3)hints.push(["Identify the baseline and constraints.","Choose a pattern that reduces repeated work.","Trace boundary cases and explain complexity."][hints.length]);
      const p={id:customId(platform,url),title,platform,url,topic:fd.get("topic"),difficulty:fd.get("difficulty"),hints};state.custom.push(p);save();modal=null;openView("problem",p.id);toast("Problem added to roadmap.");return;
    }
    if(f.id==="checkpoint-form"){
      const t=tBy(f.dataset.id);if(!t)return;
      const answers=t.checkpoint.map((_,i)=>{const v=fd.get("q"+i);return v===null?-1:Number(v)});
      const r=checkpointResult(t,answers);quizFeedback={...r,id:t.id};
      if(r.passed&&!passedCheckpoint(t.id)){state.checkpoints[t.id]={passed:true,at:Date.now()};save();toast("Checkpoint passed · +25 XP!");}else if(r.passed){toast("Checkpoint reviewed.");}
      render();$("#checkpoint")?.scrollIntoView({block:"start"});return;
    }
    if(f.id==="preferences"){
      state.name=String(fd.get("name")).trim().slice(0,60);state.goal=Number(fd.get("goal"));state.language=fd.get("language");save();render();toast("Preferences saved.");return;
    }
    if(f.id==="import-results-form"){
      const a=state.accounts.find(x=>x.id===modal.id),file=fd.get("file");let raw=String(fd.get("json")||"").trim();if(file?.size){if(file.size>1_000_000)throw Error("Choose a file under 1 MB.");if(raw)throw Error("Choose one input: paste text or select a file.");raw=await file.text();}const items=parseResultInput(raw);const n=importResults(a,items,false);modal=null;render();toast("Imported "+n.newCount+" new submission records.");return;
    }
    if(f.id==="backup-form"){
      const file=fd.get("file");if(!file||file.size>10_000_000)throw new Error("Choose a Forge JSON backup smaller than 10 MB.");
      state=validateBackup(JSON.parse(await file.text()));reconcileCatalog();save();modal=null;openView("dashboard");toast("Backup restored.");return;
    }
  }catch(err){toast(err.message);}
});
async function init(){
 try{const [a,b]=await Promise.all([fetch("/catalog.json"),fetch("/api/config")]);if(!a.ok||!b.ok)throw Error("Runtime unavailable");catalog=await a.json();config=await b.json();state.theme=themeKey();reconcileCatalog();render();setInterval(tickSprint,1000);}
 catch(e){$("#app").innerHTML='<div class="loading"><h2>Unable to open Forge</h2><p>Start the local server using python server.py, then visit http://127.0.0.1:8765.</p></div>';}
}
init();
