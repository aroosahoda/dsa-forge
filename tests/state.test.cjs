const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const src = fs.readFileSync(path.join(root,"web/app.js"),"utf8").replace(/\ninit\(\);\s*$/, "");
const context = vm.createContext({
  console, URL, Intl, Date, Math, JSON, setTimeout, clearTimeout,
  localStorage:{getItem:()=>null,setItem:()=>{}},
  document:{addEventListener:()=>{}}
});
vm.runInContext(src,context);
const run = s => vm.runInContext(s,context);
run("catalog="+fs.readFileSync(path.join(root,"web/catalog.json"),"utf8"));
assert.equal(run("allProblems().length"),85);
assert.equal(run("topics().length"),18);
assert.equal(run("plan().length"),3);
assert.equal(run("settings().includes('Training preferences')"),true);
assert.equal(run("dashboard().includes('Sharpen your DSA')"),true);
assert.equal(run("roadmap().includes('Foundations')"),true);
assert.equal(run("bank().includes('Problem bank')"),true);
run("problemId='local:count-cold-mornings'");
assert.equal(run("problemPage().includes('Run tests')"),true);
run("problemId='lc:two-sum'");
assert.equal(run("problemPage().includes('Official problem statement')"),true);
run("state.accounts.push({id:'codeforces:test',platform:'codeforces',handle:'test'});state.active.codeforces='codeforces:test'");
run("updateRecord(pBy('codeforces:4A'),'attempted','codeforces','medium')");
run("updateRecord(pBy('codeforces:4A'),'solved','self','medium')");
assert.equal(run("rec(pBy('codeforces:4A')).source"),"self","failed official verdict must not certify a manual acceptance");
run("updateRecord(pBy('codeforces:4A'),'solved','codeforces','medium')");
assert.equal(run("rec(pBy('codeforces:4A')).source"),"codeforces");
run("state.accounts.push({id:'codeforces:second',platform:'codeforces',handle:'second'});state.active.codeforces='codeforces:second'");
assert.equal(run("recordStatus(pBy('codeforces:4A'))"),"new","accounts must be isolated");
const payload=JSON.stringify([{title:"Watermelon",url:"https://codeforces.com/problemset/problem/4/A",verdict:"OK",timestamp:1700000000,submissionId:"99"}]);
assert.equal(run("importResults(state.accounts[1],"+payload+",true).newCount"),1);
assert.equal(run("importResults(state.accounts[1],"+payload+",true).newCount"),0);
assert.equal(run("rec(pBy('codeforces:4A')).status"),"solved");
assert.equal(run("safeUrl('javascript:alert(1)','leetcode')"),"");
assert.equal(run("safeUrl('https://leetcode.com.evil.test/problems/two-sum/','leetcode')"),"");
assert.equal(run("validateBackup(JSON.parse(JSON.stringify(state))).version"),1);
console.log("Frontend state and rendering smoke tests passed.");
