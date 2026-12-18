async function call(guildId,data){
 const secret=process.env.SLOTH_WEBHOOK_SECRET;if(!secret||guildId!==process.env.GUILD_ID)throw Error("Sloth settings are not configured.");
 const r=await fetch("https://sloth-website-production.up.railway.app/api/automod/bot",{method:"POST",headers:{"Content-Type":"application/json","X-Sloth-Secret":secret},body:JSON.stringify({guildId,...data}),signal:AbortSignal.timeout(15000)});
 const d=await r.json();if(!r.ok)throw Error(d.error||"Sloth settings request failed.");return d;
}
function tracker(){const entries=new Map();return (key,now,count,seconds)=>{if(entries.size>=10000&&!entries.has(key))entries.delete(entries.keys().next().value);const e=entries.get(key)||[];const recent=e.filter(n=>now-n<seconds*1000);recent.push(now);if(recent.length>=count){entries.delete(key);return true;}entries.set(key,recent);return false;};}
function detect(c,msg,hit,duplicate,now=Date.now()){
 if(c.mentionLimit>0&&(msg.mentions.users.size+msg.mentions.roles.size+(msg.mentions.everyone?1:0))>=c.mentionLimit)return "mentions";
 const content=msg.content?.trim()||"";
 if(content&&c.blockedDomains?.length){for(const match of content.matchAll(/(?:https?:\/\/|www\.)[^\s<>]+/gi)){try{const host=new URL(match[0].startsWith("www.")?"https://"+match[0]:match[0]).hostname.toLowerCase();if(c.blockedDomains.some(d=>host===d||host.endsWith("."+d)))return "domain";}catch{}}}
 if(content&&c.duplicateLimit>=2&&duplicate(msg.author.id+":"+require("node:crypto").createHash("sha256").update(content.toLowerCase().replace(/\s+/g," ")).digest("hex"),now,c.duplicateLimit,c.seconds))return "duplicate";
 if(hit(msg.author.id,now,c.count,c.seconds))return "rate";return null;
}
function install(client){
 let config=null,updated=0,refreshing=false;const hit=tracker(),duplicate=tracker(),pending=new Set();
 async function refresh(){if(refreshing)return;refreshing=true;try{config=(await call(process.env.GUILD_ID,{action:"config"})).config;updated=Date.now();}catch(e){console.warn("Automod config unavailable:",e.message);}finally{refreshing=false;}}
 client.once("ready",()=>{void refresh();setInterval(refresh,30000).unref();});
 client.on("messageCreate",async msg=>{try{
 const c=config,m=msg.member;if(!c?.enabled||Date.now()-updated>90000||msg.guildId!==process.env.GUILD_ID||!m||msg.author.bot||msg.webhookId||!m.moderatable||m.permissions.has("ManageMessages")||c.exemptRoles.some(r=>m.roles.cache.has(r))||m.isCommunicationDisabled()||pending.has(m.id))return;
 const reason=detect(c,msg,hit,duplicate);if(!reason)return;pending.add(m.id);try{await call(msg.guildId,{action:"strike",target:m.id,event:msg.id,reason});}finally{pending.delete(m.id);}
 }catch(e){console.warn("Automod action failed:",e.message);}});
}
module.exports={install,call,tracker,detect};
