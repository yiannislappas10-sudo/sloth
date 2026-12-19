const APPEAL_URL = "https://discord.gg/TyqKAsMYn";
const actions = {ban:"Ban",kick:"Kick",mute:"Mute",timeout:"Timeout",jail:"Jail",warning:"Warning"};
// Send only the final action and the reason intended for the affected member.
function punishmentMessage({guildName,action,reason,duration,detail}){
 if(!Object.hasOwn(actions,action))throw Error("Unsupported punishment notice");
 const safe=(v,limit)=>String(v??"").replace(/[@]/g,"@\u200b").slice(0,limit);
 return {content:[
  "**Moderation notice**",
  "A moderation action has been applied to your account in **"+safe(guildName,100)+"**.",
  "**Action:** "+actions[action],
  "**Reason:** "+(safe(reason,600)||"No reason provided."),
  ...(duration?["**Duration:** "+safe(duration,80)]:[]),
  ...(detail?["**Details:** "+safe(detail,500)]:[]),
  "",
  "If you believe this punishment was incorrect, you can submit an appeal in our appeal server:",
  APPEAL_URL
 ].join("\n"),allowedMentions:{parse:[]}};
}
async function notifyPunishment(client,guildName,userId,action,reason,duration,detail){
 try{
  const user=await client.users.fetch(userId);
  if(user.bot)return false;
  await user.send(punishmentMessage({guildName,action,reason,duration,detail}));
  return true;
 }catch(e){console.warn("Punishment notification not delivered",action,userId,e.code||e.message);return false;}
}
// A ban can remove the last shared guild, so try to deliver the appeal link
// before removal without claiming an action has already succeeded.
async function prepareBanNotice(client,guildName,userId,reason,duration){
 let message;
 try{
  const user=await client.users.fetch(userId);
  if(!user.bot){const payload=punishmentMessage({guildName,action:"ban",reason,duration});
   payload.content=payload.content.replace("A moderation action has been applied to your account","A moderator is processing a proposed ban of your account");
   message=await user.send(payload);}
 }catch(e){console.warn("Pre-ban notification not delivered",userId,e.code||e.message);}
 return async(applied,detail)=>{
  if(!message){if(applied)return notifyPunishment(client,guildName,userId,"ban",reason,duration,detail);return false;}
  try{
   const payload=applied?punishmentMessage({guildName,action:"ban",reason,duration,detail}):{content:"The proposed ban was not applied. No ban was issued by this action.",allowedMentions:{parse:[]}};
   await message.edit(payload);return true;
  }catch(e){console.warn("Could not update pre-ban notification",userId,e.code||e.message);return false;}
 };
}
function auditPunishments(entry,types,roles={},now=Date.now()){
 if(!entry.targetId)return [];
 if(entry.action===types.MemberBanAdd)return [{action:"ban"}];
 if(entry.action===types.MemberKick)return [{action:"kick"}];
 if(entry.action===types.MemberUpdate){
  const c=entry.changes?.find(x=>x.key==="communication_disabled_until"),end=Date.parse(c?.new);
  if(Number.isFinite(end)&&end>now&&end!==Date.parse(c?.old))return [{action:"timeout",duration:"Until "+new Date(end).toISOString().replace("T"," ").slice(0,16)+" UTC"}];
 }
 if(entry.action===types.MemberRoleUpdate){
  const added=entry.changes?.find(x=>x.key==="$add")?.new;
  if(!Array.isArray(added))return [];
  return ["mute","jail"].filter(action=>roles[action]&&added.some(r=>r.id===roles[action])).map(action=>({action}));
 }
 return [];
}
module.exports={APPEAL_URL,punishmentMessage,notifyPunishment,prepareBanNotice,auditPunishments};
