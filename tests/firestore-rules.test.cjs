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

test('36 student publication and recovery transaction preserves visibility and backups',async()=>{
 const {writeBatch,runTransaction}=require('firebase/firestore');
 const assert=require('node:assert/strict');
 const env=await initializeTestEnvironment({projectId:'demo-pakkom-stable',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
 try{
 await env.clearFirestore();
 const ids=Array.from({length:36},(_,i)=>String(100+i));
 await env.withSecurityRulesDisabled(async c=>{
 const db=c.firestore(),b=writeBatch(db);
 b.set(doc(db,'users/a'),{role:'admin'});
 for(const nis of ids){b.set(doc(db,'users/s'+nis),{role:'student',nis});b.set(doc(db,'records/'+nis+'_2'),{nis,semester:'2',kelas:'9F',scores:{math:80}});}
 await b.commit();
 });
 const a=env.authenticatedContext('a').firestore(),s=env.authenticatedContext('s100').firestore();
 const batch=writeBatch(a);
 for(const nis of ids)batch.set(doc(a,'academicDrafts/'+nis+'_2'),{nis,semester:'2',kelas:'9F',scores:{math:90}});
 await assertSucceeds(batch.commit());
 assert.equal((await getDoc(doc(s,'records/100_2'))).data().scores.math,80);
 await assertFails(getDoc(doc(s,'academicDrafts/100_2')));
 await assertFails(getDoc(doc(s,'academicControl/publication')));
 async function publish(version){
 await runTransaction(a,async tx=>{
 const guard=doc(a,'academicControl/publication');await tx.get(guard);
 const rows=await Promise.all(ids.map(async nis=>({nis,old:await tx.get(doc(a,'records/'+nis+'_2')),draft:await tx.get(doc(a,'academicDrafts/'+nis+'_2'))})));
 for(const {nis,old,draft} of rows){
 const id=nis+'_2',next=draft.data();
 tx.set(doc(a,'academicVersions/'+version+'/rows/'+id),{before:old.data(),after:next});
 tx.set(old.ref,next);tx.delete(draft.ref);
 tx.set(doc(a,'studentSummaries/'+id),{nis,semester:'2',studentAverage:next.scores.math});
 }
 tx.set(doc(a,'academicVersions/'+version),{count:36});tx.set(guard,{version});
 });
 }
 await assertSucceeds(publish('v1'));
 assert.equal((await getDoc(doc(s,'records/100_2'))).data().scores.math,90);
 assert.equal((await getDoc(doc(s,'studentSummaries/100_2'))).data().studentAverage,90);
 await assertFails(getDoc(doc(s,'records/101_2')));
 const recovery=writeBatch(a);
 for(const nis of ids){const id=nis+'_2',backup=await getDoc(doc(a,'academicVersions/v1/rows/'+id));recovery.set(doc(a,'academicDrafts/'+id),backup.data().before);}
 await assertSucceeds(recovery.commit());
 assert.equal((await getDoc(doc(s,'records/100_2'))).data().scores.math,90);
 await assertSucceeds(publish('v2'));
 assert.equal((await getDoc(doc(s,'records/100_2'))).data().scores.math,80);
 assert.equal((await getDoc(doc(s,'studentSummaries/100_2'))).data().studentAverage,80);
 assert.equal((await getDoc(doc(a,'academicVersions/v1/rows/100_2'))).data().after.scores.math,90);
 }finally{await env.cleanup()}
});

test('certificate portrait remains private until publication and only owner can read',async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-pakkom-stable',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
 try{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>{const db=c.firestore();await Promise.all([setDoc(doc(db,'users/a'),{role:'admin'}),setDoc(doc(db,'users/s'),{role:'student',nis:'100'}),setDoc(doc(db,'users/t'),{role:'student',nis:'200'})]);});
 const a=env.authenticatedContext('a').firestore(),s=env.authenticatedContext('s').firestore(),t=env.authenticatedContext('t').firestore();
 const award={nis:'100',kind:'top3',position:1,status:'draft',photo:'synthetic-portrait'};
 await assertSucceeds(setDoc(doc(a,'awards/test'),award));
 await assertFails(getDoc(doc(s,'awards/test')));
 await assertFails(getDoc(doc(t,'awards/test')));
 await assertSucceeds(setDoc(doc(a,'awards/test'),{...award,status:'published'}));
 await assertSucceeds(getDoc(doc(s,'awards/test')));
 await assertFails(getDoc(doc(t,'awards/test')));
 await assertFails(setDoc(doc(s,'awards/test'),{...award,status:'published'}));
 }finally{await env.cleanup()}
});

test('admin manages student photos without allowing cross-student writes',async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-pakkom-stable',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});
 try{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>{const db=c.firestore();await Promise.all([setDoc(doc(db,'users/a'),{role:'admin'}),setDoc(doc(db,'users/s'),{role:'student',nis:'100'}),setDoc(doc(db,'users/t'),{role:'student',nis:'200'})]);});
 const a=env.authenticatedContext('a').firestore(),s=env.authenticatedContext('s').firestore(),t=env.authenticatedContext('t').firestore();
 const photo={photo:'data:image/jpeg;base64,AAAA'};
 await assertSucceeds(setDoc(doc(a,'studentPhotos/s'),photo));
 await assertSucceeds(getDoc(doc(s,'studentPhotos/s')));
 await assertFails(getDoc(doc(t,'studentPhotos/s')));
 await assertFails(setDoc(doc(t,'studentPhotos/s'),photo));
 await assertSucceeds(setDoc(doc(s,'studentPhotos/s'),photo));
 await assertSucceeds(setDoc(doc(a,'studentPhotos/s'),{photo:'data:image/jpeg;base64,BBBB'}));
 await assertFails(setDoc(doc(a,'studentPhotos/a'),photo));
 await assertFails(setDoc(doc(a,'studentPhotos/missing'),photo));
 await assertFails(setDoc(doc(a,'studentPhotos/s'),{photo:'invalid'}));
 const {deleteDoc}=require('firebase/firestore');
 await assertFails(deleteDoc(doc(t,'studentPhotos/s')));
 await assertSucceeds(deleteDoc(doc(a,'studentPhotos/s')));
 }finally{await env.cleanup()}
});
