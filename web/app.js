"use strict";
const $ = (s, root=document) => root.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, x => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const fmt = v => new Intl.NumberFormat().format(v);
const dateKey = (v=Date.now()) => {const d=new Date(v);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
const dayOffset = (n, date=Date.now()) => {let d=new Date(date);d.setDate(d.getDate()+n);return d.getTime();};
const humanDate = v => new Date(v).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
const PLATFORMS = {local:{label:"Forge",mark:"F",host:[]},leetcode:{label:"LeetCode",mark:"LC",host:["leetcode.com","www.leetcode.com"],profile:h=>"https://leetcode.com/u/"+encodeURIComponent(h)+"/"},codeforces:{label:"Codeforces",mark:"CF",host:["codeforces.com","www.codeforces.com"],profile:h=>"https://codeforces.com/profile/"+encodeURIComponent(h)},gfg:{label:"GeeksforGeeks",mark:"GfG",host:["geeksforgeeks.org","www.geeksforgeeks.org","practice.geeksforgeeks.org"],profile:h=>"https://www.geeksforgeeks.org/user/"+encodeURIComponent(h)+"/"},codechef:{label:"CodeChef",mark:"CC",host:["codechef.com","www.codechef.com"],profile:h=>"https://www.codechef.com/users/"+encodeURIComponent(h)}};
function safeUrl(url,platform){
  try {const u=new URL(url);return u.protocol==="https:" && !u.username && !u.password && PLATFORMS[platform]?.host.includes(u.hostname) ? u.href : "";}catch{return "";}
}
const STORE="dsa-forge-v1";
const defaults=()=>({version:1,name:"",goal:3,language:"python",order:[],focus:[],accounts:[],active:{},records:{},drafts:{},notes:{},bookmarks:[],custom:[],activity:[],imports:{},theme:"dark"});
let state=defaults(),catalog,config={runner:false,node:false},view="dashboard",topicId=null,problemId=null,hintCount=0,result=null,modal=null,navOpen=false,activeLanguage="python",filter={query:"",topic:"all",platform:"all",difficulty:"all",status:"all"},page=1,toastTimer;
try {const saved=JSON.parse(localStorage.getItem(STORE)||"null");if(saved?.version===1)state={...defaults(),...saved};}catch{}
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
  state.records[k]={...old,status:effectiveStatus,source:evidence,confidence:preserve?old.confidence:confidence,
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
  const due=reviewDue(), priorities=state.focus.length?orderedTopics().filter(t=>state.focus.includes(t.id)):orderedTopics();
  const candidates=[...priorities,...orderedTopics().filter(t=>!priorities.includes(t))].flatMap(t=>allProblems().filter(p=>p.topic===t.id&&!solved(p)));
  // Revisit due records first, avoid repeats and prioritize partially attempted problems.
  let ids=new Set();
  return [...due,...candidates].filter(p=>{if(ids.has(p.id))return false;ids.add(p.id);return true;}).slice(0,state.goal);
}
function openView(next,id=null){
  view=next; navOpen=false;modal=null;
  if(next==="topic")topicId=id;
  if(next==="problem"){
    problemId=id;let p=pBy(id);if(!p){view="bank";return render();}
    hintCount=0;result=null;activeLanguage=p.platform==="local"&& !["python","javascript"].includes(state.language)?"python":state.language;
  }
  if(next==="bank"){page=1;}
  render();window.scrollTo({top:0,behavior:"instant"});
}
const NAV=[["dashboard","⌂","Overview"],["roadmap","▤","Roadmap"],["bank","<>","Problem bank"],["review","⟲","Review queue"],["accounts","◎","Accounts"],["settings","⚙","Settings"]];
function nav(){
  return '<aside class="sidebar '+(navOpen?"open":"")+'"><div class="brand"><span class="logo-mark">F</span><div><strong>DSA Forge</strong><span>TRAIN WITH INTENT</span></div></div><div><div class="nav-label">Training</div><nav class="nav" aria-label="Primary navigation">'+NAV.slice(0,4).map(([v,i,l])=>'<button data-action="nav" data-view="'+v+'" class="'+(view===v||view==="topic"&&v==="roadmap"||view==="problem"&&v==="bank"?"active":"")+'"><span class="nav-icon">'+esc(i)+'</span>'+l+(v==="review"&&reviewDue().length?' <span class="tag">'+reviewDue().length+'</span>':"")+'</button>').join("")+'</nav></div><div><div class="nav-label">Workspace</div><nav class="nav">'+NAV.slice(4).map(([v,i,l])=>'<button data-action="nav" data-view="'+v+'" class="'+(view===v?"active":"")+'"><span class="nav-icon">'+esc(i)+'</span>'+l+'</button>').join("")+'</nav></div><div class="sidebar-bottom"><div class="row"><span class="avatar">'+esc((state.name||"You")[0].toUpperCase())+'</span><div style="min-width:0"><strong>'+esc(state.name||"Your workspace")+'</strong><div class="tiny">Stored on this device</div></div></div><div class="divider"></div><div class="row between small"><span>Linked profiles</span><b class="accent">'+state.accounts.length+'</b></div><button type="button" class="btn sm ghost" style="width:100%;margin-top:10px" data-action="nav" data-view="accounts">Manage accounts</button></div></aside>';
}
function topbar(){
  const title=view==="topic"?tBy(topicId)?.title:view==="problem"?pBy(problemId)?.title:NAV.find(n=>n[0]===view)?.[2];
  return '<header class="topbar"><div class="breadcrumb"><button class="btn sm mobile-toggle" data-action="toggle-nav" aria-label="Open navigation">☰</button><span>Workspace</span><span>/</span><b>'+esc(title||"Overview")+'</b></div><div class="topbar-right"><span class="tag local"><span class="status-dot"></span>Local workspace</span>'+btn("Connect account","add-account","","sm ghost")+'</div></header>';
}
function head(title,sub,action=""){return '<div class="page-head"><div><h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></div>'+action+'</div>';}
function statCard(label,value,sub,icon){return '<div class="panel stat-card"><div class="row between"><span class="stat-label">'+esc(label)+'</span><span class="stat-icon">'+esc(icon)+'</span></div><span class="stat-value">'+esc(value)+'</span><span class="small">'+esc(sub)+'</span></div>';}
function heatmap(activeDays){
  // 84 consecutive local dates, oldest to newest; not a platform streak.
  let cells=[];for(let i=83;i>=0;i--){const d=dateKey(dayOffset(-i)),n=activeDays.get(d)||0;cells.push('<div class="heat-cell" data-n="'+Math.min(n,4)+'" title="'+d+': '+n+' local activity event(s)" aria-label="'+d+': '+n+' events"></div>');}
  return '<div class="heat" aria-label="Local activity for the last 84 days">'+cells.join("")+'</div><div class="row between" style="margin-top:10px"><span class="tiny">84 days ago</span><div class="heat-legend">Less <i></i><i style="background:#1e6558"></i><i style="background:#238c75"></i><i style="background:#3cd8a6"></i><i style="background:#9bf1bb"></i> More</div><span class="tiny">Today</span></div>';
}
function dashboard(){
  const s=stats(),daily=plan(),next=daily[0];
  const weak=orderedTopics().map(t=>({t,...roadmapCount(t)})).filter(x=>x.total).sort((a,b)=>pct(a.done,a.total)-pct(b.done,b.total)).slice(0,5);
  return '<div class="stack gap20"><div class="hero"><div><div class="hero-kicker">Your training session · '+esc(new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"}))+'</div><h1>'+esc(state.name?"Ready, "+state.name.split(" ")[0]+"?":"Sharpen your DSA.")+'</h1><p>Build pattern intuition, solve with confidence, and keep your progress across platforms in one place.</p><div class="row">'+(next?btn("Start today’s session","open-problem",'data-id="'+esc(next.id)+'"',"primary"):btn("Review roadmap","nav",'data-view="roadmap"',"primary"))+btn("Browse roadmap","nav",'data-view="roadmap"',"ghost")+'</div></div><div class="hero-graphic"><div class="ring" style="--progress:'+s.completion+'%"><div class="ring-inner"><strong>'+s.completion+'%</strong><span>roadmap complete</span></div></div></div></div>'+
  '<div class="grid4">'+statCard("Problems completed",s.done+"/"+s.total,"Current account selection","✓")+statCard("Local streak",s.streak+" days","Practice activity, not official streak","~")+statCard("Today’s goal",s.todayCount+"/"+state.goal,"Unique problems completed today","◎")+statCard("Reviews due",s.due,"Spaced repetition queue","⟲")+'</div>'+
  '<div class="grid2"><section class="panel"><div class="panel-head"><div><h2>Today’s training</h2><p>Due reviews first, then focused new problems.</p></div><span class="tag local">'+state.goal+' / day</span></div>'+
  (daily.length?daily.map(p=>'<div class="session-item"><div class="row">'+platformIcon(p.platform)+'<div><button class="problem-title" data-action="open-problem" data-id="'+esc(p.id)+'">'+esc(p.title)+'</button><span class="small">'+esc(tBy(p.topic)?.title||"Custom")+' · '+(rec(p).due<=Date.now()?"Review":"Practice")+'</span></div></div>'+difficulty(p)+btn("Open","open-problem",'data-id="'+esc(p.id)+'"',"sm")+'</div>').join(""):'<div class="empty"><h3>All caught up!</h3><p>Review completed topics or add more problems.</p></div>')+
  '</section><section class="panel"><div class="panel-head"><div><h2>Practice activity</h2><p>Local actions and imported submission history</p></div><span class="tag">'+s.activeDays.size+' active days</span></div>'+heatmap(s.activeDays)+'<div class="divider" style="margin:17px 0"></div><div class="row between"><div><strong>Daily consistency</strong><div class="small">Local tracking does not change platform streaks.</div></div><b class="accent">'+s.streak+'d</b></div></section></div>'+
  '<div class="grid2"><section class="panel"><div class="panel-head"><div><h2>Focus areas</h2><p>Completion by pattern; prioritize the weakest.</p></div>'+btn("Roadmap","nav",'data-view="roadmap"',"sm ghost")+'</div><div class="pattern-list">'+weak.map(({t,done,total})=>'<div class="pattern-row"><button class="problem-title" data-action="open-topic" data-id="'+esc(t.id)+'">'+esc(t.title)+'</button><span class="small" style="text-align:right">'+done+'/'+total+'</span>'+bar(pct(done,total))+'</div>').join("")+'</div></section><section class="panel"><div class="panel-head"><div><h2>Platform accounts</h2><p>Track separate handles and select your active profile.</p></div>'+btn("Manage","nav",'data-view="accounts"',"sm ghost")+'</div>'+
  (state.accounts.length?state.accounts.slice(0,5).map(a=>'<div class="session-item"><div class="row">'+platformIcon(a.platform)+'<div><strong>'+esc(a.handle)+'</strong><div class="small">'+esc(platformName(a.platform))+'</div></div></div><span class="tag">'+(state.active[a.platform]===a.id?"Active":"Linked")+'</span></div>').join(""):'<div class="empty"><h3>No profiles connected</h3><p>Add your LeetCode, Codeforces, CodeChef or GeeksforGeeks handle.</p>'+btn("Connect profile","add-account","","primary")+'</div>')+'</section></div></div>';
}
function topicCard(t,i){
  const c=roadmapCount(t),focus=state.focus.includes(t.id);
  return '<article class="panel topic-card"><div class="row between"><span class="topic-number">'+String(i+1).padStart(2,"0")+'</span><div class="topic-controls"><button data-action="focus-topic" data-id="'+esc(t.id)+'" title="'+(focus?"Remove focus":"Prioritize topic")+'" aria-label="'+(focus?"Remove focus":"Prioritize topic")+'">'+(focus?"★":"☆")+'</button><button data-action="move-topic" data-dir="-1" data-id="'+esc(t.id)+'" title="Move earlier" aria-label="Move earlier">↑</button><button data-action="move-topic" data-dir="1" data-id="'+esc(t.id)+'" title="Move later" aria-label="Move later">↓</button></div></div><div><h3>'+esc(t.title)+'</h3><p>'+esc(t.subtitle)+'</p></div>'+bar(pct(c.done,c.total))+'<div class="progress-meta"><span>'+c.done+' of '+c.total+' complete</span>'+btn("Study","open-topic",'data-id="'+esc(t.id)+'"',"sm ghost")+'</div></article>';
}
function roadmap(){
  let order=orderedTopics(), groups=[...new Set(order.map(t=>t.phase))];
  let custom=state.order.length>0;
  return head("Your roadmap","An original, fundamentals-to-advanced curriculum. Star priority topics or reorder your route.",btn("Personalize","nav",'data-view="settings"',"ghost"))+
  '<div class="panel panel-flat" style="margin-bottom:18px"><div class="row between wrap"><div><h3>'+stats().done+' / '+stats().total+' problems completed</h3><p class="small">'+topics().length+' modules · '+state.focus.length+' priority topics</p></div>'+(custom?btn("Reset order","reset-order","","sm ghost"):"")+'</div><div style="margin-top:12px">'+bar(stats().completion)+'</div></div>'+
  (custom?'<div class="grid3">'+order.map(topicCard).join("")+'</div>':groups.map(g=>'<div class="phase-title"><h3>'+esc(g)+'</h3><div class="line"></div></div><div class="grid3">'+order.filter(t=>t.phase===g).map(t=>topicCard(t,order.indexOf(t))).join("")+'</div>').join(""));
}
function problemRow(p){
  const r=rec(p);
  return '<div class="problem-row">'+statusIcon(p)+'<div class="stack gap6"><button class="problem-title" data-action="open-problem" data-id="'+esc(p.id)+'">'+esc(p.title)+'</button><span class="tiny">'+esc(tBy(p.topic)?.title||"Custom")+(r.source&&r.status==="solved"?" · "+(r.source==="codeforces"?"CF verified":r.source==="local"?"Local tests":r.source==="import"?"Imported":"Self-reported"):"")+'</span></div>'+difficulty(p)+'<span class="platform hide-small">'+platformIcon(p.platform)+esc(platformName(p.platform))+'</span><span class="small hide-small">'+(r.status==="solved"?"Complete":r.status==="attempted"?"Attempted":"New")+'</span><button class="star '+(state.bookmarks.includes(p.id)?"active":"")+'" data-action="bookmark" data-id="'+esc(p.id)+'" aria-label="'+(state.bookmarks.includes(p.id)?"Remove bookmark":"Bookmark")+'">'+(state.bookmarks.includes(p.id)?"★":"☆")+'</button></div>';
}
const problemHeader='<div class="problem-row problem-header"><span></span><span>Problem</span><span>Level</span><span class="hide-small">Platform</span><span class="hide-small">Progress</span><span></span></div>';
function topicPage(){
  const t=tBy(topicId);if(!t)return roadmap();let ps=allProblems().filter(p=>p.topic===t.id),c=roadmapCount(t);
  return head(t.title,t.subtitle,btn("All modules","nav",'data-view="roadmap"',"ghost"))+'<div class="stack gap20"><div class="lesson"><h3>Pattern briefing</h3><p>'+esc(t.lesson)+'</p><p class="small"><b>Train:</b> '+esc(t.exercise)+'</p></div><div class="panel"><div class="panel-head"><div><h2>Practice sequence</h2><p>'+c.done+' of '+c.total+' completed · original drill first, then platform practice</p></div>'+btn(state.focus.includes(t.id)?"★ Prioritized":"☆ Prioritize","focus-topic",'data-id="'+esc(t.id)+'"',"sm ghost")+'</div>'+bar(pct(c.done,c.total))+'<div style="margin-top:14px">'+problemHeader+ps.map(problemRow).join("")+'</div></div></div>';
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
  '<section class="panel"><header class="work-head"><h3>Solution workspace</h3><span class="tag local">Local draft</span></header><div class="editor-toolbar"><select id="language" aria-label="Programming language">'+options(langs,activeLanguage)+'</select><div class="row">'+btn("Reset","reset-draft","","sm ghost")+btn("Copy","copy-code","","sm ghost")+'</div></div><div class="editor-area"><div class="line-numbers" id="line-numbers">'+Array.from({length:Math.max(15,code.split("\n").length)},(_,i)=>i+1).join("<br>")+'</div><textarea class="code-editor" id="editor" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Code editor">'+esc(code)+'</textarea></div><div class="editor-footer"><span class="small" id="draft-status">Auto-saved locally</span><div class="row">'+(local?btn("Run tests","run-tests","","primary"):(url?'<a class="btn primary" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Submit on '+esc(platformName(p.platform))+'</a>':""))+'</div></div>'+
  '<div class="test-cases" id="test-output"><h3>'+(local?"Test cases":"Official-site handoff")+'</h3>'+testDisplay(p)+'</div><div class="work-body" style="border-top:1px solid var(--line)">'+(local&&!config.runner?'<div class="notice">Local runner is disabled. Start the app with <code>--enable-runner</code> to execute your own trusted Python or JavaScript code.</div>':!local?'<div class="notice">Copy your draft and submit it on the official site. Only a platform-accepted submission counts toward its streak. Local completion is self-reported.</div>':'')+
  '<div class="stack gap10"><h3>Log your practice</h3><p class="small">Choose a confidence level to schedule a review. Mark platform completion only after checking the official verdict.</p><div class="confidence">'+[["low","Low · 1d"],["medium","Okay · 3d"],["high","Strong · 7d"]].map(([v,l])=>btn(l,"log-progress",'data-confidence="'+v+'" data-status="attempted"',"sm ghost")).join("")+'</div><div class="row wrap">'+btn(local?"Mark practiced":"Record accepted (self-reported)","log-progress",'data-confidence="medium" data-status="solved"',"primary")+btn("Schedule confident review","log-progress",'data-confidence="high" data-status="solved"',"ghost")+'</div>'+(r.due?'<p class="small">Next review: '+esc(humanDate(r.due))+'</p>':'')+'</div></div></section></div>';
}
function accountCounts(a){
  const records=Object.entries(state.records).filter(([k])=>k.startsWith(a.id+"|"));
  return {solved:records.filter(([,r])=>r.status==="solved").length,attempted:records.filter(([,r])=>r.status==="attempted").length,verified:records.filter(([,r])=>r.source==="codeforces"&&r.status==="solved").length};
}
function accounts(){
  return head("Connected accounts","Link more than one handle per platform. Practice with an active account, without mixing records.",btn("Add account","add-account","","primary"))+
  '<div class="notice" style="margin-bottom:18px"><b>Connection model:</b> Codeforces can import public verdicts using its official API. LeetCode, CodeChef and GeeksforGeeks use profile links and user-entered/imported records; this app never requests credentials or modifies external accounts.</div>'+
  '<div class="grid3 account-grid">'+(state.accounts.length?state.accounts.map(a=>{
    const c=accountCounts(a),active=state.active[a.platform]===a.id;
    return '<article class="panel account-card"><div class="account-head">'+platformIcon(a.platform)+'<div style="flex:1;overflow-wrap:anywhere"><h3>'+esc(a.handle)+'</h3><span class="small">'+esc(platformName(a.platform))+'</span></div><span class="tag '+(active?"local":"")+'">'+(active?"Active":"Linked")+'</span></div><div class="account-stats"><div><strong>'+c.solved+'</strong><span>Completed</span></div><div><strong>'+c.attempted+'</strong><span>Attempted</span></div></div><p class="connection-details">'+(a.platform==="codeforces"?c.verified+" verified accepted problems"+(a.lastSync?" · Last sync "+esc(humanDate(a.lastSync)):" · Not synced"):"Profile link · manual or imported verdicts")+'</p><div class="row wrap"><a class="btn sm ghost" href="'+esc(PLATFORMS[a.platform].profile(a.handle))+'" target="_blank" rel="noopener noreferrer">Open profile</a>'+(!active?btn("Set active","activate-account",'data-id="'+esc(a.id)+'"',"sm"): "")+(a.platform==="codeforces"?btn("Sync history","sync-account",'data-id="'+esc(a.id)+'"',"sm primary"):"")+btn("Import results","import-results",'data-id="'+esc(a.id)+'"',"sm")+'</div><button class="btn sm ghost danger" data-action="remove-account" data-id="'+esc(a.id)+'">Remove profile</button></article>';
  }).join(""):'<div class="panel empty" style="grid-column:1/-1"><h3>Your accounts will appear here</h3><p>No sign-in tokens required. Add a handle to start organizing platform-specific progress.</p>'+btn("Add your first account","add-account","","primary")+'</div>')+'</div><section class="panel" style="margin-top:20px"><div class="panel-head"><h2>Integration guide</h2></div><div class="grid2">'+Object.entries(PLATFORMS).filter(([k])=>k!=="local").map(([k,v])=>'<div class="panel panel-flat"><div class="row">'+platformIcon(k)+'<h3>'+esc(v.label)+'</h3></div><div class="divider"></div><p class="small">'+(k==="codeforces"?"Official public API: import up to 1,000 latest submissions per sync, create problem references, and retain accepted verdict evidence. Submit through the platform.":"Link your handle, open native problem pages, submit while signed in there, then record or import your own results. No unsupported API or session cookie integration.")+'</p></div>').join("")+'</div></section>';
}
function settings(){
 return head("Personalize your forge","Your priorities, language and records stay on this computer unless you export them.")+
 '<div class="grid2"><section class="panel"><div class="panel-head"><h2>Training preferences</h2></div><form class="stack" id="preferences"><div class="form-row"><label for="name">Display name</label><input id="name" name="name" maxlength="60" placeholder="Your name" value="'+esc(state.name)+'"></div><div class="form-row"><label for="goal">Daily problem goal</label><select id="goal" name="goal">'+options([1,2,3,4,5,6,7,8,9,10].map(n=>[String(n),n+" problems"]),String(state.goal))+'</select></div><div class="form-row"><label for="preferred-lang">Preferred language</label><select id="preferred-lang" name="language">'+options([["python","Python"],["javascript","JavaScript"],["java","Java"],["cpp","C++"],["c","C"]],state.language)+'</select></div><div class="form-row"><label>Priority topics</label><div class="chip-row">'+topics().map(t=>'<button type="button" class="chip '+(state.focus.includes(t.id)?"active":"")+'" data-action="focus-topic" data-id="'+esc(t.id)+'">'+esc(t.title)+'</button>').join("")+'</div></div><button class="btn primary" type="submit">Save preferences</button></form></section><section class="panel"><div class="panel-head"><h2>Local data and runtime</h2></div><div class="stack"><p class="muted">Progress, notes, drafts and linked handles live in your browser local storage on this exact localhost origin.</p><div class="row between"><span>Python/JavaScript runner</span><span class="tag '+(config.runner?"local":"")+'">'+(config.runner?"Enabled":"Disabled")+'</span></div><div class="row between"><span>Node.js detected</span><span class="tag">'+(config.node?"Yes":"No")+'</span></div><p class="small">The optional runner is not sandboxed. Execute only your own trusted code. Standard operation requires Python 3.10+; JavaScript tests also require Node.js.</p><div class="divider"></div>'+btn("Export full backup","export-backup","","primary")+btn("Import full backup","import-backup","","ghost")+'<p class="small">Use backups to move workspaces between computers or browsers. Import replaces the current workspace only after confirmation.</p>'+btn("Reset local data","reset-data","","danger")+'</div></section></div>';
}
function modalHtml(){
  if(!modal)return "";
  let title="",body="";
  if(modal.type==="account"){
    title="Link a coding profile";body='<form id="account-form" class="stack"><div class="form-row"><label for="platform">Platform</label><select id="platform" name="platform">'+options(Object.entries(PLATFORMS).filter(([k])=>k!=="local").map(([k,v])=>[k,v.label]),"leetcode")+'</select></div><div class="form-row"><label for="handle">Account handle</label><input required id="handle" name="handle" maxlength="80" placeholder="e.g. your_username"></div><p class="small">Use a public profile handle, not a password, token or session cookie. This links a profile for tracking; it does not authenticate you on that platform.</p><button type="submit" class="btn primary">Link profile</button></form>';
  }else if(modal.type==="problem"){
    title="Add a platform problem";body='<form id="custom-form" class="stack"><div class="form-row"><label for="custom-title">Problem title</label><input id="custom-title" name="title" required maxlength="100"></div><div class="grid2"><div class="form-row"><label>Platform</label><select name="platform">'+options(Object.entries(PLATFORMS).filter(([k])=>k!=="local").map(([k,v])=>[k,v.label]),"leetcode")+'</select></div><div class="form-row"><label>Difficulty</label><select name="difficulty">'+options([["Easy","Easy"],["Medium","Medium"],["Hard","Hard"]],"Medium")+'</select></div></div><div class="form-row"><label>Topic</label><select name="topic">'+options(topics().map(t=>[t.id,t.title]),"arrays")+'</select></div><div class="form-row"><label for="custom-url">Official problem URL</label><input id="custom-url" type="url" name="url" required placeholder="https://..."></div><div class="form-row"><label for="custom-hints">Your own hints (one per line, optional)</label><textarea id="custom-hints" name="hints" placeholder="Think about the constraints…"></textarea></div><button type="submit" class="btn primary">Add to roadmap</button></form>';
  }else if(modal.type==="import-results"){
    let a=state.accounts.find(a=>a.id===modal.id);title="Import results · "+a.handle;body='<form id="import-results-form" class="stack"><p class="muted">Paste a JSON array of your own submission records. Each must include the official URL, title, verdict and optional ISO timestamp. Imported verdicts are self-supplied, not independently verified.</p><pre class="code-sample">'+esc(JSON.stringify([{title:"Example problem",url:a.platform==="leetcode"?"https://leetcode.com/problems/two-sum/":PLATFORMS[a.platform].profile(a.handle),verdict:"Accepted",timestamp:"2026-01-01T12:00:00Z"}],null,2))+'</pre><div class="form-row"><label for="import-json">Results JSON</label><textarea id="import-json" name="json" required placeholder="Paste JSON…"></textarea></div><button type="submit" class="btn primary">Import results</button></form>';
  }else if(modal.type==="solution"){
    let p=pBy(problemId);title="Reference solution";body='<div class="stack"><p class="muted">Try explaining why each step works before reading the implementation.</p><pre class="code-sample">'+esc(p.solution[activeLanguage])+'</pre>'+btn("Copy reference code","copy-reference","","ghost")+'</div>';
  }else if(modal.type==="backup"){
    title="Import a workspace backup";body='<form id="backup-form" class="stack"><p class="notice">This replaces your current local data. Export a backup first if you want to preserve it.</p><input name="file" type="file" accept=".json,application/json" required><label class="checkbox-line"><input type="checkbox" name="confirm" required> I understand this replaces current data.</label><button type="submit" class="btn primary">Restore backup</button></form>';
  }
  return '<div class="modal-backdrop" id="modal-backdrop"><section role="dialog" aria-modal="true" aria-label="'+esc(title)+'" class="modal"><header><h2>'+esc(title)+'</h2><button class="modal-close" data-action="close-modal" aria-label="Close dialog">×</button></header>'+body+'</section></div>';
}
function render(){
  let body;
  switch(view){case"roadmap":body=roadmap();break;case"topic":body=topicPage();break;case"bank":body=bank();break;case"problem":body=problemPage();break;case"review":body=review();break;case"accounts":body=accounts();break;case"settings":body=settings();break;default:body=dashboard();}
  $("#app").innerHTML='<div class="shell">'+nav()+'<main class="main">'+topbar()+'<div class="content">'+body+'</div></main></div>'+modalHtml();
  if(modal){const first=$(".modal input, .modal select, .modal textarea, .modal button");first?.focus();}
}
async function api(path,data){
  const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  const out=await r.json();if(!r.ok)throw new Error(out.error||"Request failed.");return out;
}
function accountId(platform,handle){return platform+":"+handle.toLowerCase();}
function customId(platform,url){let u=new URL(url);return platform+":custom:"+u.pathname.replace(/\/$/,"").toLowerCase();}
function normalizedUrl(url,platform){
  const safe=safeUrl(url,platform);if(!safe)return "";
  let u=new URL(safe);return u.hostname.replace(/^www\./,"")+u.pathname.replace(/\/$/,"").toLowerCase();
}
function findOrCreateImported(a,item){
  const url=safeUrl(item.url,a.platform);if(!url)throw new Error("Invalid official URL: "+item.url);
  let existing=allProblems().find(p=>p.platform===a.platform&&normalizedUrl(p.url,p.platform)===normalizedUrl(url,a.platform));
  // Codeforces official URLs may also use /contest/<id>/problem/<index>.
  if(!existing&&a.platform==="codeforces"&&item.problemId)existing=pBy("codeforces:"+item.problemId);
  if(existing)return existing;
  const tags=item.tags||[],t=tags.includes("graphs")?"graphs":tags.includes("dp")?"dp":tags.includes("greedy")?"greedy":tags.includes("binary search")?"search":tags.includes("sortings")?"sort":tags.includes("strings")?"strings":tags.includes("trees")?"trees":tags.includes("data structures")?"arrays":"mixed";
  const p={id:customId(a.platform,url),platform:a.platform,url,title:String(item.title||"Imported problem").slice(0,100),topic:t,difficulty:Number(item.rating)>=1900?"Hard":Number(item.rating)>=1300?"Medium":"Easy",hints:["Read the input constraints and identify a baseline.","Look for repeated computation and a suitable data structure.","Explain correctness and complexity; test boundary cases."]};
  state.custom.push(p);return p;
}
function importResults(a,items,verified=false){
  if(!Array.isArray(items)||items.length>1000)throw new Error("Expected an array of at most 1,000 results.");
  // Validate every row before modifying any state.
  const validated=items.map(item=>{
    if(!item||typeof item!=="object"||typeof item.title!=="string"||!safeUrl(item.url,a.platform)||typeof item.verdict!=="string")throw new Error("Every record requires title, valid official URL and verdict.");
    let timestamp=typeof item.timestamp==="number"?(item.timestamp<1e12?item.timestamp*1000:item.timestamp):item.timestamp?Date.parse(item.timestamp):Date.now();
    if(!Number.isFinite(timestamp)||timestamp<0||timestamp>Date.now()+86400000)throw new Error("Invalid submission timestamp.");
    return {...item,timestamp};
  });
  let accepted=0,newCount=0;
  for(const item of validated.sort((a,b)=>a.timestamp-b.timestamp)){
    const p=findOrCreateImported(a,item),ok=["ok","accepted","ac"].includes(item.verdict.toLowerCase().trim());
    const fingerprint=a.id+"|"+(item.submissionId||p.id+"|"+item.verdict+"|"+item.timestamp);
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
    if(!state.activity.some(x=>x.account===a.id&&x.pid===p.id&&x.timestamp===item.timestamp))state.activity.push({account:a.id,pid:p.id,platform:p.platform,type:ok?"completed":"attempt",timestamp:item.timestamp});
  }
  save();return {newCount,accepted};
}
function downloadBackup(){
  const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download="dsa-forge-backup-"+dateKey()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function validateBackup(b){
  if(!b||b.version!==1||!Array.isArray(b.accounts)||!Array.isArray(b.custom)||!Array.isArray(b.activity)||!Array.isArray(b.order)||!Array.isArray(b.focus)||!Array.isArray(b.bookmarks)||!["records","drafts","notes","imports","active"].every(k=>b[k]&&typeof b[k]==="object"&&!Array.isArray(b[k])))throw new Error("Invalid Forge backup format.");
  if(!Number.isInteger(b.goal)||b.goal<1||b.goal>10||typeof b.name!=="string"||!["python","javascript","java","cpp","c"].includes(b.language))throw new Error("Invalid preference data.");
  if(!b.accounts.every(a=>a&&a.id===accountId(a.platform,String(a.handle))&&PLATFORMS[a.platform]?.profile&&typeof a.handle==="string"&&/^[A-Za-z0-9_.-]{1,80}$/.test(a.handle)))throw new Error("Invalid linked profiles.");
  if(!b.custom.every(p=>p&&typeof p.id==="string"&&typeof p.title==="string"&&safeUrl(p.url,p.platform)&&tBy(p.topic)&&["Easy","Medium","Hard"].includes(p.difficulty)&&Array.isArray(p.hints)&&p.hints.every(h=>typeof h==="string")))throw new Error("Invalid custom problems.");
  if(!b.activity.every(a=>a&&typeof a.pid==="string"&&Number.isFinite(a.timestamp)&&a.timestamp>=0&&a.timestamp<=Date.now()+86400000&&typeof a.account==="string"&&["attempt","completed"].includes(a.type)))throw new Error("Invalid activity records.");
  if(!Object.values(b.records).every(r=>r&&["attempted","solved"].includes(r.status)&&["self","local","import","codeforces"].includes(r.source)&&Number.isFinite(r.last)&&Number.isFinite(r.due)&&["low","medium","high"].includes(r.confidence)))throw new Error("Invalid problem records.");
  if(!Object.values(b.drafts).every(x=>typeof x==="string")||!Object.values(b.notes).every(x=>typeof x==="string")||!b.bookmarks.every(x=>typeof x==="string")||!b.order.every(x=>typeof x==="string")||!b.focus.every(x=>typeof x==="string"))throw new Error("Invalid workspace fields.");
  return {...defaults(),...b};
}
async function copyText(s){
  try{await navigator.clipboard.writeText(s);toast("Copied to clipboard.");}catch{const input=$("#editor");if(input){input.focus();input.select();toast("Select and copy using Ctrl+C / Cmd+C.");}else toast("Clipboard unavailable in this browser.");}
}
function handleAction(e){
  const el=e.target.closest("[data-action]");if(!el)return;
  const action=el.dataset.action,id=el.dataset.id;
  switch(action){
  case"nav":openView(el.dataset.view);break;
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
  case"sync-account":{const a=state.accounts.find(x=>x.id===id);if(!a)return;el.disabled=true;el.textContent="Syncing…";api("/api/codeforces/sync",{handle:a.handle}).then(out=>{const n=importResults(a,out.submissions,true);a.lastSync=Date.now();save();render();toast("Synced "+n.newCount+" new records, "+n.accepted+" accepted submissions.");}).catch(err=>{toast(err.message);render();});break;}
  case"reveal-hint":hintCount=Math.min(hintCount+1,pBy(problemId).hints.length);render();break;
  case"show-solution":modal={type:"solution"};render();break;
  case"copy-reference":copyText(pBy(problemId).solution[activeLanguage]);break;
  case"copy-code":copyText(editorCode(pBy(problemId)));break;
  case"reset-draft":if(confirm("Reset this language draft?")){delete state.drafts[draftKey(pBy(problemId))];save();result=null;render();}break;
  case"log-progress":{const p=pBy(problemId),status=el.dataset.status;if(p.platform!=="local"&&status==="solved"&&!confirm("Record this as a self-reported completion? Confirm only if you have checked your accepted verdict on the official platform."))break;updateRecord(p,status,"self",el.dataset.confidence);render();toast("Practice logged · review scheduled.");break;}
  case"run-tests":{
    const p=pBy(problemId);if(!config.runner){toast("Restart server.py with --enable-runner to run your own trusted code.");break;}
    const pid=p.id,lang=activeLanguage,account=selectedAccount(p.platform),code=editorCode(p);el.disabled=true;el.textContent="Running…";$("#test-output").innerHTML='<h3>Running local tests…</h3>';
    api("/api/run",{problemId:pid,language:lang,code}).then(out=>{updateRecord(p,out.passed===out.total?"solved":"attempted","local","medium",Date.now(),account);if(view==="problem"&&problemId===pid&&activeLanguage===lang){result=out;render();}toast(out.passed+" / "+out.total+" local tests passed.");}).catch(err=>{if(view==="problem"&&problemId===pid){result={error:err.message};render();}toast(err.message);});break;}
  case"export-backup":downloadBackup();break;
  case"import-backup":modal={type:"backup"};render();break;
  case"reset-data":if(confirm("Erase all local accounts, drafts and progress? Export a backup first.")){state=defaults();save();openView("dashboard");toast("Workspace reset.");}break;
  }
}
document.addEventListener("click",handleAction);
document.addEventListener("click",e=>{if(e.target.id==="modal-backdrop"){modal=null;render();}});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&modal){modal=null;render();}
  if(e.key==="Tab"&&e.target.id==="editor"){e.preventDefault();const t=e.target,start=t.selectionStart,end=t.selectionEnd;t.setRangeText("    ",start,end,"end");t.dispatchEvent(new Event("input",{bubbles:true}));}
});
document.addEventListener("input",e=>{
  if(e.target.id==="problem-search"){filter.query=e.target.value;page=1;$("#bank-results").innerHTML=bankResults();}
  if(e.target.id==="editor"&&view==="problem"){
    state.drafts[draftKey(pBy(problemId))]=e.target.value;save();
    const lines=Math.max(15,e.target.value.split("\n").length);$("#line-numbers").innerHTML=Array.from({length:lines},(_,i)=>i+1).join("<br>");
    $("#draft-status").textContent="Saved locally";
  }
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
      const title=String(fd.get("title")).trim(),platform=fd.get("platform"),url=safeUrl(fd.get("url"),platform);
      if(!title||!url||!tBy(fd.get("topic")))throw new Error("Enter a title and an official HTTPS problem URL for the selected platform.");
      if(allProblems().some(p=>p.platform===platform&&normalizedUrl(p.url,platform)===normalizedUrl(url,platform)))throw new Error("This problem is already in the bank.");
      const hints=String(fd.get("hints")).split("\n").map(x=>x.trim()).filter(Boolean).slice(0,3);
      while(hints.length<3)hints.push(["Identify the baseline and constraints.","Choose a pattern that reduces repeated work.","Trace boundary cases and explain complexity."][hints.length]);
      const p={id:customId(platform,url),title,platform,url,topic:fd.get("topic"),difficulty:fd.get("difficulty"),hints};state.custom.push(p);save();modal=null;openView("problem",p.id);toast("Problem added to roadmap.");return;
    }
    if(f.id==="preferences"){
      state.name=String(fd.get("name")).trim().slice(0,60);state.goal=Number(fd.get("goal"));state.language=fd.get("language");save();render();toast("Preferences saved.");return;
    }
    if(f.id==="import-results-form"){
      const a=state.accounts.find(x=>x.id===modal.id);const items=JSON.parse(fd.get("json"));const n=importResults(a,items,false);modal=null;render();toast("Imported "+n.newCount+" new submission records.");return;
    }
    if(f.id==="backup-form"){
      const file=fd.get("file");if(!file||file.size>10_000_000)throw new Error("Choose a Forge JSON backup smaller than 10 MB.");
      state=validateBackup(JSON.parse(await file.text()));save();modal=null;openView("dashboard");toast("Backup restored.");return;
    }
  }catch(err){toast(err.message);}
});
async function init(){
 try{const [a,b]=await Promise.all([fetch("/catalog.json"),fetch("/api/config")]);catalog=await a.json();config=await b.json();render();}
 catch(e){$("#app").innerHTML='<div class="loading"><h2>Unable to open Forge</h2><p>Start the local server using python server.py, then visit http://127.0.0.1:8765.</p></div>';}
}
init();
