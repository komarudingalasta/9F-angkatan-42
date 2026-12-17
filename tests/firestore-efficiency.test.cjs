const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');const src=fs.readFileSync('app.js','utf8');
test('concurrent recap reads share one query and preserve outside dates',async()=>{
 let calls=0;let release;const wait=new Promise(r=>release=r);const query={where(){return this}};
 const ctx=vm.createContext({adminHistoryReady:false,currentUser:{uid:'admin'},isAdmin:()=>true,attendance:[{date:'2026-11-01'},{date:'2026-12-01',old:true}],db:{collection:()=>query},fetchCollection:async()=>{calls++;await wait;return [{date:'2026-12-01',fresh:true}]}});
 vm.runInContext(src.slice(src.indexOf('let recapPending=new Map();'),src.indexOf('async function renderRecap()')),ctx);
 const p={mode:'month',month:'2026-12'};const a=ctx.ensureRecapPeriod(p),b=ctx.ensureRecapPeriod(p);assert.equal(calls,1);release();await Promise.all([a,b]);assert.equal(ctx.attendance.length,2);assert.equal(ctx.attendance[1].fresh,true);
});
test('academic navigation does not request full attendance history',()=>{const body=src.slice(src.indexOf('async function showPage(page)'),src.indexOf('function setupTabs'));assert.ok(!body.includes('ensureAdminHistory()'));});
