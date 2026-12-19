async function call(guildId,data){
 const secret=process.env.SLOTH_WEBHOOK_SECRET;if(!secret||guildId!==process.env.GUILD_ID)throw Error("Sloth settings are not configured.");
 const r=await fetch("https://sloth-website-production.up.railway.app/api/automod/bot",{method:"POST",headers:{"Content-Type":"application/json","X-Sloth-Secret":secret},body:JSON.stringify({guildId,...data}),signal:AbortSignal.timeout(15000)});
 const d=await r.json();if(!r.ok)throw Error(d.error||"Sloth settings request failed.");return d;
}
const {notifyPunishment,auditPunishments}=require("./utils/punishment-notice");
const {MUTED_ROLE_ID}=require("./moderation/config");
const {tracker,detect,accountAgeDays,raidTracker}=require("./website/automod-rules");
function install(client){
 let config=null,updated=0,refreshing=false;const hit=tracker(),duplicate=tracker(),pending=new Set(),raid=raidTracker();
 async function refresh(){if(refreshing)return;refreshing=true;try{config=(await call(process.env.GUILD_ID,{action:"config"})).config;updated=Date.now();}catch(e){console.warn("Automod config unavailable:",e.message);}finally{refreshing=false;}}
 client.once("ready",()=>{void refresh();setInterval(refresh,30000).unref();});
 const seenAudit=new Set();
 client.on("guildAuditLogEntryCreate",async(entry,guild)=>{try{
 if(guild.id!==process.env.GUILD_ID||!entry.executorId||entry.executorId===client.user?.id||seenAudit.has(entry.id))return;
 seenAudit.add(entry.id);if(seenAudit.size>2000)seenAudit.delete(seenAudit.values().next().value);
 const {AuditLogEvent}=require("discord.js");
 for(const notice of auditPunishments(entry,AuditLogEvent,{mute:MUTED_ROLE_ID,jail:config?.jailRole}))await notifyPunishment(client,guild.name,entry.targetId,notice.action,entry.reason,notice.duration);
 }catch(e){console.warn("Native punishment notification failed",e.code||e.message);}});
 client.on("guildMemberAdd",async member=>{try{
 if(member.guild.id!==process.env.GUILD_ID||member.user.bot)return;
 const ownerId=process.env.SLOTH_ALERT_OWNER_ID||"1441030741998702592";
 const age=accountAgeDays(member.id),c=config;
 const alert=async content=>{try{const owner=await client.users.fetch(ownerId);await owner.send({content,allowedMentions:{parse:[]}});}catch(e){console.warn("Owner security DM could not be delivered",e.code||e.message);}};
 if(age!==null&&age<30)void alert("Sloth security alert: "+member.guild.name+" — "+member.user.username+" ("+member.id+") joined with an account "+age+" day(s) old, under 30 days.");
 if(!c?.raidEnabled||Date.now()-updated>90000)return;
 const state=raid(Date.now(),c);
 if(state.started)void alert("Sloth raid protection activated in "+member.guild.name+": "+c.raidCount+" or more joins within "+c.raidSeconds+" seconds. Protection lasts "+c.raidDuration+" minutes.");
 if(state.active&&c.raidTimeout>0&&age!==null&&age<30&&member.moderatable&&member.id!==ownerId&&!member.permissions.has("ManageMessages")&&!member.isCommunicationDisabled()&&!c.exemptRoles.some(r=>member.roles.cache.has(r))){
 await member.timeout(c.raidTimeout*60000,"Sloth raid protection: recent account joined during join surge");
 await notifyPunishment(client,member.guild.name,member.id,"timeout","Raid protection: new account joined during a join surge",c.raidTimeout+" minutes");
 await call(member.guild.id,{action:"raid-log",target:member.id,minutes:c.raidTimeout}).catch(console.warn);
 }
 }catch(e){console.warn("Raid protection action failed",e.message);}});
 client.on("messageCreate",async msg=>{try{
 const c=config,m=msg.member;if(!c?.enabled||Date.now()-updated>90000||msg.guildId!==process.env.GUILD_ID||!m||msg.author.bot||msg.webhookId||!m.moderatable||m.permissions.has("ManageMessages")||c.exemptRoles.some(r=>m.roles.cache.has(r))||m.isCommunicationDisabled()||pending.has(m.id))return;
 const reason=detect(c,msg,hit,duplicate);if(!reason)return;pending.add(m.id);try{const result=await call(msg.guildId,{action:"strike",target:m.id,event:msg.id,reason});if(result.ok)await notifyPunishment(client,msg.guild.name,m.id,"timeout",({rate:"Sending messages too quickly",mentions:"Excessive mentions",duplicate:"Repeated messages",domain:"Blocked link domain"})[reason]||"AutoMod violation",result.minutes+" minutes");}finally{pending.delete(m.id);}
 }catch(e){console.warn("Automod action failed:",e.message);}});
}
module.exports={install,call,tracker,detect};
