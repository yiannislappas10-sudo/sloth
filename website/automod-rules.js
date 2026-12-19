function tracker(){const entries=new Map();return (key,now,count,seconds)=>{if(entries.size>=10000&&!entries.has(key))entries.delete(entries.keys().next().value);const e=entries.get(key)||[];const recent=e.filter(n=>now-n<seconds*1000);recent.push(now);if(recent.length>=count){entries.delete(key);return true;}entries.set(key,recent);return false;};}
function detect(c,msg,hit,duplicate,now=Date.now()){
 if(c.mentionLimit>0&&(msg.mentions.users.size+msg.mentions.roles.size+(msg.mentions.everyone?1:0))>=c.mentionLimit)return "mentions";
 const content=msg.content?.trim()||"";
 if(content&&c.blockedDomains?.length){for(const match of content.matchAll(/(?:https?:\/\/|www\.)[^\s<>]+/gi)){try{const host=new URL(match[0].startsWith("www.")?"https://"+match[0]:match[0]).hostname.toLowerCase();if(c.blockedDomains.some(d=>host===d||host.endsWith("."+d)))return "domain";}catch{}}}
 if(content&&c.duplicateLimit>=2&&duplicate(msg.author.id+":"+require("node:crypto").createHash("sha256").update(content.toLowerCase().replace(/\s+/g," ")).digest("hex"),now,c.duplicateLimit,c.seconds))return "duplicate";
 if(hit(msg.author.id,now,c.count,c.seconds))return "rate";return null;
}

function accountAgeDays(id,now=Date.now()){if(!/^\d{17,20}$/.test(id))return null;const t=Number((BigInt(id)>>22n)+1420070400000n);return t<=now?Math.floor((now-t)/86400000):null;}
function simulate(c,input){
 const count=Number(input.count??1),mentions=Number(input.mentions??0),seconds=Number(input.seconds??1),previous=Number(input.previous??0);
 if(!Number.isInteger(count)||count<1||count>100||!Number.isInteger(mentions)||mentions<0||mentions>100||!Number.isFinite(seconds)||seconds<0||seconds>3600||!Number.isInteger(previous)||previous<0||previous>1000||typeof input.content!=='string'||input.content.length>4000)throw Error('Invalid simulation input.');
 if(!c.enabled)return {reason:null,minutes:0,enabled:false};
 const hit=tracker(),duplicate=tracker();let reason=null;
 for(let n=0;n<count;n++){reason=detect(c,{author:{id:'simulation'},content:input.repeat===false?input.content+' '+n:input.content,mentions:{users:{size:mentions},roles:{size:0},everyone:false}},hit,duplicate,100000+n*seconds*1000);if(reason)break;}
 return {enabled:true,reason,minutes:reason?(c.ladder?.length?c.ladder[Math.min(previous,c.ladder.length-1)]:c.minutes):0};
}
function raidTracker(){let joins=[],until=0;return (now,c)=>{joins=joins.filter(t=>now-t<c.raidSeconds*1000);joins.push(now);const started=now>=until&&joins.length>=c.raidCount;if(started)until=now+c.raidDuration*60000;return {active:now<until,started};};}
module.exports={tracker,detect,simulate,accountAgeDays,raidTracker};
