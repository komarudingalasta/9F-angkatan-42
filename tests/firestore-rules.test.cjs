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
