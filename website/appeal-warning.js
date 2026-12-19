const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const SOURCE="1578770984046166078",TARGET="1529246492332920872";
const validId=x=>typeof x==="string"&&/^\d{17,20}$/.test(x);
function botAuthorized(secret,provided){return !!secret&&typeof provided==="string"&&crypto.timingSafeEqual(crypto.createHash("sha256").update(secret).digest(),crypto.createHash("sha256").update(provided).digest());}
function createWarningQueue({guildId,dataDir,audit}){
 const file=path.join(dataDir,"warning-appeals.json");
 const read=()=>{try{return JSON.parse(fs.readFileSync(file,"utf8"));}catch(e){if(e.code==="ENOENT")return {};throw e;}};
 const write=rows=>{fs.mkdirSync(dataDir,{recursive:true});fs.writeFileSync(file+".tmp",JSON.stringify(rows),{mode:0o600});fs.renameSync(file+".tmp",file);};
 function enqueue(i){
  if(guildId!==TARGET||i.sourceGuildId!==SOURCE||!validId(i.userId)||!Number.isSafeInteger(i.warningBefore))throw Error("Invalid warning appeal.");
  const key=SOURCE+":"+i.roundId,rows=read(),old=rows[key];
  if(old){if(old.userId!==i.userId||old.caseId!==i.caseId||old.warningBefore!==i.warningBefore)throw Error("Warning appeal identity mismatch.");return {status:old.status};}
  rows[key]={key,caseId:i.caseId,roundId:i.roundId,userId:i.userId,warningBefore:i.warningBefore,status:"pending"};write(rows);return {status:"pending"};
 }
 function pending(){return Object.values(read()).filter(r=>r.status==="pending").slice(0,20);}
 function complete(i){
  if(typeof i.key!=="string"||!new RegExp("^"+SOURCE+":\\d{1,20}$").test(i.key))throw Error("Invalid warning appeal key.");
  const rows=read(),r=rows[i.key];if(!r||i.userId!==r.userId||!["ready","not_active","punishment_changed"].includes(i.status)||!Number.isInteger(i.pointsRemoved)||i.pointsRemoved<0||i.pointsRemoved>100000)throw Error("Invalid warning appeal receipt.");
  if(r.status!=="pending")return {status:r.status};
  r.status=i.status;r.pointsRemoved=i.pointsRemoved;r.completedAt=Date.now();write(rows);
  audit({actor:"system",target:r.userId,event:"appeal.warning",category:"warnings",details:{caseId:r.caseId,roundId:r.roundId,status:r.status,pointsRemoved:r.pointsRemoved}});
  return {status:r.status};
 }
 return {enqueue,pending,complete};
}
module.exports={botAuthorized,createWarningQueue};
