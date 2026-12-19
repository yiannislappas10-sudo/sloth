const fs=require("node:fs"),path=require("node:path");
const validId=x=>typeof x==="string"&&/^\d{17,20}$/.test(x);
const safeRoleMask=1024n|2048n|65536n|64n|16384n|32768n|262144n|1048576n|2147483648n;
const defaults={enabled:false,count:6,seconds:5,minutes:10,exemptRoles:[],jailRole:"",jailStaffRoles:[],jailMinutes:0,mentionLimit:0,duplicateLimit:0,blockedDomains:[],ladder:[],ladderDays:7,raidEnabled:false,raidCount:8,raidSeconds:15,raidDuration:10,raidTimeout:0};
function normalize(i,roles,guildId){
 const integer=(v,min,max)=>{v=Number(v);if(!Number.isInteger(v)||v<min||v>max)throw Error("Invalid spam limits.");return v;};
 const ids=list=>{if(!Array.isArray(list)||list.length>50||list.some(id=>!validId(id)||id===guildId||!roles.some(r=>r.id===id)))throw Error("Choose existing roles.");return [...new Set(list)];};
 const jailRole=i.jailRole||"";if(jailRole){const r=roles.find(r=>r.id===jailRole);if(!r||r.id===guildId||r.managed||(BigInt(r.permissions)&~safeRoleMask)!==0n)throw Error("Choose a non-privileged jail role.");}
 const domains=Array.isArray(i.blockedDomains)?i.blockedDomains.map(x=>String(x).trim().toLowerCase()).filter(Boolean):[];if(domains.length>50||domains.some(x=>x.length>253||!/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(x)))throw Error("Enter valid domain names, without URLs.");
 const ladder=Array.isArray(i.ladder)?i.ladder.map(x=>integer(x,1,40320)):[];if(ladder.length>10||ladder.some((x,n)=>n>0&&x<ladder[n-1]))throw Error("Use up to 10 increasing timeout durations.");
 return {raidEnabled:i.raidEnabled===true,raidCount:integer(i.raidCount??8,3,100),raidSeconds:integer(i.raidSeconds??15,5,120),raidDuration:integer(i.raidDuration??10,1,120),raidTimeout:integer(i.raidTimeout??0,0,60),jailMinutes:integer(i.jailMinutes??0,0,40320),mentionLimit:integer(i.mentionLimit??0,0,50),duplicateLimit:integer(i.duplicateLimit??0,0,30),blockedDomains:[...new Set(domains)],ladder,ladderDays:integer(i.ladderDays??7,1,90),enabled:i.enabled===true,count:integer(i.count,3,30),seconds:integer(i.seconds,2,60),minutes:integer(i.minutes,1,1440),exemptRoles:ids(i.exemptRoles||[]),jailRole,jailStaffRoles:ids(i.jailStaffRoles||[])};
}
module.exports=function({guildId,dataDir,discord,serverInfo,settings,save,isOwner,audit}){
 const file=path.join(dataDir,"jail.json");
 const read=()=>{try{return JSON.parse(fs.readFileSync(file,"utf8"))}catch(e){if(e.code==="ENOENT")return {};throw e;}};
 const write=rows=>{fs.mkdirSync(dataDir,{recursive:true});fs.writeFileSync(file+".tmp",JSON.stringify(rows),{mode:0o600});fs.renameSync(file+".tmp",file);};
 const cfg=()=>({...defaults,...settings().automod});
 let tail=Promise.resolve();const serial=fn=>{const job=tail.then(fn,fn);tail=job.catch(()=>{});return job;};
 const member=id=>discord("/guilds/"+guildId+"/members/"+id);
 async function configure(input){return serial(async()=>{const g=await serverInfo(true),c=normalize(input,g.roles,guildId);if(c.jailRole){const bot=await discord("/users/@me"),m=await member(bot.id),top=Math.max(0,...g.roles.filter(r=>m.roles.includes(r.id)).map(r=>r.position));if(g.roles.find(r=>r.id===c.jailRole).position>=top)throw Error("Move Sloth's role above the jail role.");}const s=settings();s.automod=c;save(s);return c;});}
 async function jail(actor,target,action,reason,minutes,automatic=false,expectedAt){return serial(async()=>{
 if((!automatic&&!validId(actor))||!validId(target)||actor===target||!["jail","unjail"].includes(action)||!String(reason||"").trim())throw Error("Choose a different member and enter a reason.");
 const g=await serverInfo(true),c=cfg(),records=read(),old=records[target],a=automatic?null:await member(actor),m=await member(target),bot=await discord("/users/@me"),bm=await member(bot.id),role=id=>g.roles.find(r=>r.id===id),top=ids=>Math.max(0,...ids.map(id=>role(id)?.position||0));
 const perms=ids=>[guildId,...ids].reduce((p,id)=>p|BigInt(role(id)?.permissions||0),0n);
 if(a?.user?.bot||m.user?.bot||isOwner({id:target})||target===g.guild.owner_id||(perms(m.roles)&8n))throw Error("This member is protected.");
 if(!automatic&&!isOwner({id:actor})&&(!(perms(a.roles)&(8n|268435456n))&&!a.roles.some(r=>c.jailStaffRoles.includes(r))||top(a.roles)<=top(m.roles)))throw Error("You do not have jail permission or sufficient role hierarchy.");
 if(top(bm.roles)<=top(m.roles)||!(perms(bm.roles)&(8n|268435456n)))throw Error("Sloth needs Manage Roles and a higher role.");
 const botTop=top(bm.roles);if(automatic==="appeal"&&(!old||old.at!==expectedAt||action!=="unjail"))return {ok:false,code:"punishment_changed"};if(automatic===true&&(!old||!old.expiresAt||Date.parse(old.expiresAt)>Date.now()||action!=="unjail"))return {ok:false};reason=String(reason).trim().slice(0,400);
 if(action==="jail"){
 if(old)throw Error("Member already has a jail record; use /unjail first.");
 const jr=role(c.jailRole);if(!jr||jr.managed||jr.position>=botTop||jr.id===guildId||(BigInt(jr.permissions)&~safeRoleMask)!==0n)throw Error("Configure a safe jail role first.");
 if(m.roles.includes(jr.id))throw Error("Member already has the jail role without a saved record.");
 const removed=m.roles.filter(id=>!role(id)?.managed);if(removed.some(id=>!role(id)||role(id).position>=botTop))throw Error("Sloth cannot safely remove all member roles.");
 const duration=Number(minutes??c.jailMinutes);if(!Number.isInteger(duration)||duration<0||duration>40320)throw Error("Jail duration must be 0–40320 minutes.");
 records[target]={role:jr.id,removed,actor,reason,at:new Date().toISOString(),expiresAt:duration?new Date(Date.now()+duration*60000).toISOString():null};write(records);
 // Keep managed roles; record before changing Discord so an interrupted request can be recovered.
 try{await discord("/guilds/"+guildId+"/members/"+target,"PATCH",{roles:[...m.roles.filter(id=>role(id)?.managed),jr.id]},reason);}catch(e){if([400,403,404].includes(e.status)){delete records[target];write(records);}throw e;}
 }else{
 if(!old)throw Error("No saved jail record for this member.");
 const restore=old.removed.filter(id=>role(id));if(restore.some(id=>role(id).managed||role(id).position>=botTop||(!automatic&&!isOwner({id:actor})&&role(id).position>=top(a.roles))))throw Error("Sloth cannot restore all saved roles; repair role hierarchy first.");
 await discord("/guilds/"+guildId+"/members/"+target,"PATCH",{roles:[...new Set([...m.roles.filter(id=>id!==old.role),...restore])]},reason);delete records[target];write(records);
 }
 audit({actor,target,event:"jail."+action,category:"moderation",details:{reason}});return {ok:true};
 });}
 async function releaseDue(){for(const [id,r] of Object.entries(read()))if(r.expiresAt&&Date.parse(r.expiresAt)<=Date.now()){try{await jail("system",id,"unjail","Temporary jail expired",undefined,true);}catch(e){console.warn("Scheduled release failed for",id,e.message);}}}
 const strikeFile=path.join(dataDir,"automod-strikes.json");
 async function strike(target,event,reason){return serial(async()=>{if(!validId(target)||!validId(event)||!["rate","mentions","duplicate","domain"].includes(reason))throw Error("Invalid automod event.");
 const c=cfg();if(!c.enabled||(reason==="mentions"&&!c.mentionLimit)||(reason==="duplicate"&&c.duplicateLimit<2)||(reason==="domain"&&!c.blockedDomains.length))return {ok:false};const g=await serverInfo(),m=await member(target),bot=await discord("/users/@me"),bm=await member(bot.id),role=id=>g.roles.find(r=>r.id===id),top=ids=>Math.max(0,...ids.map(id=>role(id)?.position||0)),perms=ids=>[guildId,...ids].reduce((p,id)=>p|BigInt(role(id)?.permissions||0),0n);
 if(!m.user||m.user.bot||isOwner({id:target})||target===g.guild.owner_id||(perms(m.roles)&(8n|8192n|1099511627776n))||c.exemptRoles.some(r=>m.roles.includes(r))||top(bm.roles)<=top(m.roles)||!(perms(bm.roles)&(8n|1099511627776n))||Date.parse(m.communication_disabled_until)>Date.now())return {ok:false};
 let rows={};try{rows=JSON.parse(fs.readFileSync(strikeFile,"utf8"));}catch(e){if(e.code!=="ENOENT")throw e;}const now=Date.now(),window=c.ladderDays*86400000;for(const [id,r] of Object.entries(rows))if(now-r.at>window)delete rows[id];const prior=rows[target];if(prior?.event===event)return {ok:false};const count=(prior?.count||0)+1,minutes=c.ladder.length?c.ladder[Math.min(count-1,c.ladder.length-1)]:c.minutes;
 await discord("/guilds/"+guildId+"/members/"+target,"PATCH",{communication_disabled_until:new Date(now+minutes*60000).toISOString()},"Sloth AutoMod: "+reason);
 rows[target]={count,at:now,event};fs.mkdirSync(dataDir,{recursive:true});fs.writeFileSync(strikeFile+".tmp",JSON.stringify(rows),{mode:0o600});fs.renameSync(strikeFile+".tmp",strikeFile);audit({actor:"system",target,event:"automod."+reason,category:"moderation",details:{count,minutes}});return {ok:true,count,minutes};
 });}
 return {cfg,configure,jail,releaseDue,strike,jailRecord:target=>read()[target],appealRelease:(target,expectedAt,reason)=>jail("system",target,"unjail",reason,undefined,"appeal",expectedAt)};
};
module.exports.normalize=normalize;
