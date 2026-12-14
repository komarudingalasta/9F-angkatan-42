const {test}=require('node:test');
const fs=require('node:fs');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc}=require('firebase/firestore');
test('Firestore rules compile and enforce role isolation',async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-pakkom-stable',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
 try{
 await env.withSecurityRulesDisabled(async c=>{
 const db=c.firestore();
 await Promise.all([setDoc(doc(db,'users/a'),{role:'admin'}),setDoc(doc(db,'users/s'),{role:'student',nis:'100'}),setDoc(doc(db,'records/r'),{nis:'100'}),setDoc(doc(db,'records/other'),{nis:'200'})]);
 });
 const s=env.authenticatedContext('s').firestore(),a=env.authenticatedContext('a').firestore();
 await assertSucceeds(getDoc(doc(s,'records/r')));
 await assertFails(getDoc(doc(s,'records/other')));
 await assertFails(setDoc(doc(s,'records/r'),{nis:'100'}));
 await assertSucceeds(getDoc(doc(a,'records/other')));
 await assertSucceeds(setDoc(doc(s,'studentCelebrations/s'),{theme:'ocean',seen:[]}));
 await assertFails(setDoc(doc(s,'studentCelebrations/a'),{theme:'ocean',seen:[]}));
 }finally{await env.cleanup()}
});

test('helper writes only canonical attendance for own class today',async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-pakkom-stable',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
 try{
 await env.clearFirestore();
 const date=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
 await env.withSecurityRulesDisabled(async c=>{
 const db=c.firestore();
 await Promise.all([
 setDoc(doc(db,'users/h'),{role:'student',nis:'101',attendanceHelper:true,attendanceHelperClass:'9F'}),
 setDoc(doc(db,'classRoster/100'),{nis:'100',name:'Synthetic Student',kelas:'9F'}),
 setDoc(doc(db,'classRoster/200'),{nis:'200',name:'Other Class',kelas:'9G'}),
 setDoc(doc(db,'schoolDays/'+date),{kind:'active'})
 ]);
 });
 const db=env.authenticatedContext('h').firestore();
 const row={nis:'100',name:'Synthetic Student',kelas:'9F',date,status:'Hadir',note:'',source:'Petugas Siswa',helperUid:'h'};
 await assertSucceeds(setDoc(doc(db,'attendance/100_'+date),row));
 await assertFails(setDoc(doc(db,'attendance/duplicate'),row));
 await assertFails(setDoc(doc(db,'attendance/100_2000-01-01'),{...row,date:'2000-01-01'}));
 await assertFails(setDoc(doc(db,'attendance/999_'+date),{...row,nis:'999'}));
 await assertFails(setDoc(doc(db,'attendance/200_'+date),{...row,nis:'200',name:'Other Class',kelas:'9G'}));
 await assertFails(setDoc(doc(db,'attendance/100_'+date),{...row,note:'private'}));
 await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),'attendance/100_'+date),{...row,source:'Manual'}));
 await assertFails(setDoc(doc(db,'attendance/100_'+date),row));
 }finally{await env.cleanup()}
});

test('leave request reasons are private to owner and admin',async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-pakkom-stable',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
 try{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>{
 const db=c.firestore();
 await Promise.all([setDoc(doc(db,'users/a'),{role:'admin'}),setDoc(doc(db,'users/s'),{role:'student',nis:'100'}),setDoc(doc(db,'users/h'),{role:'student',nis:'101',attendanceHelper:true,attendanceHelperClass:'9F'}),setDoc(doc(db,'leaveRequests/r'),{nis:'100',kelas:'9F',note:'Synthetic private reason',status:'Disetujui',type:'Izin'})]);
 });
 await assertSucceeds(getDoc(doc(env.authenticatedContext('s').firestore(),'leaveRequests/r')));
 await assertSucceeds(getDoc(doc(env.authenticatedContext('a').firestore(),'leaveRequests/r')));
 await assertFails(getDoc(doc(env.authenticatedContext('h').firestore(),'leaveRequests/r')));
 }finally{await env.cleanup()}
});

test('academic drafts and publication backups are admin only',async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-pakkom-stable',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
 try{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>{
 const db=c.firestore();
 await Promise.all([setDoc(doc(db,'users/a'),{role:'admin'}),setDoc(doc(db,'users/s'),{role:'student',nis:'100'}),setDoc(doc(db,'records/r'),{nis:'100',scores:{math:85}})]);
 });
 const a=env.authenticatedContext('a').firestore(),s=env.authenticatedContext('s').firestore();
 await assertSucceeds(setDoc(doc(a,'academicDrafts/r'),{nis:'100',scores:{math:92}}));
 await assertFails(getDoc(doc(s,'academicDrafts/r')));
 await assertFails(setDoc(doc(s,'academicDrafts/r'),{nis:'100'}));
 await assertSucceeds(setDoc(doc(a,'academicVersions/v'),{count:1}));
 await assertSucceeds(setDoc(doc(a,'academicVersions/v/rows/r'),{before:{math:85},after:{math:92}}));
 await assertFails(getDoc(doc(s,'academicVersions/v/rows/r')));
 await assertFails(setDoc(doc(a,'academicVersions/v/rows/r'),{before:null}));
 const official=await assertSucceeds(getDoc(doc(s,'records/r')));
 require('node:assert/strict').equal(official.data().scores.math,85);
 }finally{await env.cleanup()}
});
