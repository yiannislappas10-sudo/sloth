const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const SOURCE="1578770984046166078",TARGET="1529246492332920872";
const id=x=>typeof x==="string"&&/^\d{17,20}$/.test(x);
function signedBody(i){return [i.sourceGuildId,i.caseId,i.roundId,i.userId,i.issuedAt,...(i.action!==undefined?[i.action]:[]),...(i.action==="warning"?[i.warningBefore]:[])].join(":");}
function authorized(i,signature,key,now=Date.now()){
 if(!key||!i||(i.action!==undefined&&!["ban","mute","timeout","jail","kick","warning"].includes(i.action))||(i.action==="warning"&&(!Number.isSafeInteger(i.warningBefore)||i.warningBefore<0||i.warningBefore>i.issuedAt))||i.sourceGuildId!==SOURCE||!id(i.userId)||typeof i.caseId!=="string"||!/^\d{1,20}$/.test(i.caseId)||typeof i.roundId!=="string"||!/^\d{1,20}$/.test(i.roundId)||!Number.isSafeInteger(i.issuedAt)||Math.abs(now-i.issuedAt)>300000||typeof signature!=="string"||!/^[a-f0-9]{64}$/.test(signature)||signature.length!==64)return false;
 const expected=crypto.createHmac("sha256",key).update(signedBody(i)).digest();
 return crypto.timingSafeEqual(expected,Buffer.from(signature,"hex"));
}
function publicInviteChannels(g,preferred){
 const everyone=g.roles.find(r=>r.id===g.guild.id),bit=1024n;
 return g.channels.filter(c=>[0,5].includes(c.type)&&c.permission_overwrites?.every(o=>o.id!==g.guild.id||!(BigInt(o.deny||0)&bit))&&((BigInt(everyone?.permissions||0)&bit)!==0n||c.permission_overwrites?.some(o=>o.id===g.guild.id&&(BigInt(o.allow||0)&bit)))).sort((a,b)=>{const rank=c=>c.id===preferred?0:c.id===g.guild.system_channel_id?1:2;return rank(a)-rank(b)||(a.position||0)-(b.position||0);});
}
function createAppealUnban({guildId,dataDir,discord,serverInfo,settings,audit,automod}){
 const file=path.join(dataDir,"appeal-unbans.json");
 const read=()=>{try{return JSON.parse(fs.readFileSync(file,"utf8"));}catch(e){if(e.code==="ENOENT")return {};throw e;}};
 const write=rows=>{fs.mkdirSync(dataDir,{recursive:true});fs.writeFileSync(file+".tmp",JSON.stringify(rows),{mode:0o600});fs.renameSync(file+".tmp",file);};

 async function run(i){
  if(guildId!==TARGET)throw Error("Wrong target server.");
  const key=i.sourceGuildId+":"+i.roundId,rows=read();let entry=rows[key];
  const action=i.action||"ban",memberPath="/guilds/"+guildId+"/members/"+i.userId,banPath="/guilds/"+guildId+"/bans/"+i.userId,reason="Appeal #"+i.caseId+" approved by vote #"+i.roundId;
  const get=async p=>{try{return await discord(p);}catch(e){if(e.status===404||[10007,10026].includes(e.discordCode))return null;throw e;}};
  if(action==="warning")throw Error("Warning appeals must use the warning queue.");
  if(entry&&(entry.userId!==i.userId||entry.caseId!==i.caseId||(entry.action||"ban")!==action))throw Error("Appeal action identity mismatch.");
  if(action==="mute"||action==="timeout"||action==="jail"){
   const member=await get(memberPath);if(!member)return {status:"not_active"};
   const jail=action==="jail",record=jail?automod.jailRecord(i.userId):null;
   const current=jail?record?.at:Date.parse(member.communication_disabled_until)>Date.now()?member.communication_disabled_until:null;
   if(!entry){
    if(!current)return {status:"not_active"};
    entry=rows[key]={caseId:i.caseId,userId:i.userId,action,initial:current,jailRole:record?.role,status:"prepared",createdAt:Date.now()};write(rows);
   }
   if(current&&current!==entry.initial)return {status:"punishment_changed"};
   if(entry.status==="prepared"){
    if(jail){
     if(current){const r=await automod.appealRelease(i.userId,entry.initial,reason);if(!r.ok)return {status:r.code||"punishment_changed"};}
     else if(member.roles.includes(entry.jailRole))return {status:"punishment_changed"};
    }else if(current)await discord(memberPath,"PATCH",{communication_disabled_until:null},reason);
    entry.status="released";write(rows);
    audit({actor:"system",target:i.userId,event:"appeal."+action,category:"moderation",details:{caseId:i.caseId,roundId:i.roundId}});
   }else if(current)return {status:"punishment_changed"};
   return {status:"ready"};
  }
  if(action==="kick"){
   if(await get(banPath))return {status:"punishment_changed"};
   if(await get(memberPath))return {status:"not_active"};
   if(!entry){entry=rows[key]={caseId:i.caseId,userId:i.userId,action,status:"released",createdAt:Date.now()};write(rows);audit({actor:"system",target:i.userId,event:"appeal.kick",category:"moderation",details:{caseId:i.caseId,roundId:i.roundId}});}
  }
  if(!entry){
   let ban;try{ban=await discord("/guilds/"+guildId+"/bans/"+i.userId);}catch(e){if(e.discordCode===10026||e.status===404)return {status:"not_banned"};throw e;}
   entry=rows[key]={caseId:i.caseId,userId:i.userId,action,initialReason:ban.reason??null,status:"prepared",createdAt:Date.now()};write(rows);
  }
  if(entry.status==="prepared"){
   // On retry, confirm the same ban is still present. No later unrelated ban is lifted.
   let ban;try{ban=await discord("/guilds/"+guildId+"/bans/"+i.userId);}catch(e){if(e.discordCode!==10026&&e.status!==404)throw e;}
   if(ban&&(ban.reason??null)!==entry.initialReason)return {status:"ban_changed"};
   if(ban)await discord("/guilds/"+guildId+"/bans/"+i.userId,"DELETE",undefined,"Appeal #"+i.caseId+" approved by vote #"+i.roundId);
   entry.status="unbanned";entry.unbannedAt=Date.now();write(rows);
   audit({actor:"system",target:i.userId,event:"appeal.unban",category:"moderation",details:{caseId:i.caseId,roundId:i.roundId}});
  }
  // Existing one-use invite is returned on retried requests; never unban twice.
  // Don't send an invite to someone who has subsequently been banned.
  try{await discord("/guilds/"+guildId+"/bans/"+i.userId);return {status:"ban_changed"};}catch(e){if(e.discordCode!==10026&&e.status!==404)throw e;}
  if(entry.invite&&entry.inviteExpiresAt>Date.now()+60000)return {status:"ready",invite:entry.invite};
  const g=await serverInfo(true),channels=publicInviteChannels(g,settings().verification?.panelChannel);
  for(const ch of channels.slice(0,30)){try{
   const invite=await discord("/channels/"+ch.id+"/invites","POST",{max_age:86400,max_uses:1,unique:true,temporary:false},"Accepted appeal #"+i.caseId);
   if(!invite?.code||!/^[a-zA-Z0-9_-]+$/.test(invite.code))continue;
   entry.invite="https://discord.gg/"+invite.code;entry.inviteExpiresAt=Date.now()+86400000;write(rows);
   return {status:"ready",invite:entry.invite};
  }catch(e){if(![400,403,404].includes(e.status))throw e;console.warn("Appeal invite candidate rejected",e.status,e.discordCode??"unknown");}}
  return {status:action==="kick"?"released_no_invite":"unbanned_no_invite"};
 }
 // Serialize changes to the shared durable file, including simultaneous cases.
 let tail=Promise.resolve();
 return i=>{const task=tail.then(()=>run(i));tail=task.catch(()=>{});return task;};
}
module.exports={authorized,signedBody,publicInviteChannels,createAppealUnban};
