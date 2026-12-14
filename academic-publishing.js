(function(root){
"use strict";
function compare(previous,incoming,mode="merge"){
 if(!["merge","replace"].includes(mode))throw Error("Invalid import mode");
 const before=previous||{},after=incoming||{},scores=mode==="merge"?{...before}:{};
 const changes=[];
 for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
  const old=before[key],has=Object.prototype.hasOwnProperty.call(after,key),had=Object.prototype.hasOwnProperty.call(before,key);
  if(!has){if(mode==="replace")changes.push({key,type:"removed",old});continue;}
  const value=after[key];
  if(typeof value!=="number"||!Number.isFinite(value)||value<0||value>100)throw Error("Invalid score: "+key);
  scores[key]=value;
  changes.push({key,type:!had?"added":old===value?"same":"changed",old,value});
 }
 return {scores,changes,dirty:changes.some(x=>x.type!=="same")};
}
const api={compare};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PakKomAcademic=api;
})(typeof globalThis!=="undefined"?globalThis:this);
