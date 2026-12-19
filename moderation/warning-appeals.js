const {resolveWarningAppeal}=require("./store");
const TARGET="1529246492332920872",SOURCE="1578770984046166078";
function install(client){
 let working=false;
 const tick=async()=>{
  const secret=process.env.SLOTH_WEBHOOK_SECRET,guildId=process.env.GUILD_ID;
  if(working||!secret||guildId!==TARGET||!client.isReady())return;working=true;
  const call=async body=>{
   const r=await fetch("https://sloth-website-production.up.railway.app/api/appeal/warnings/bot",{method:"POST",headers:{"Content-Type":"application/json","X-Sloth-Secret":secret},body:JSON.stringify({guildId,...body}),signal:AbortSignal.timeout(15000)});
   if(!r.ok)throw Error("Warning appeal relay HTTP "+r.status);return r.json();
  };
  try{const result=await call({action:"pending"});
   for(const job of result.jobs||[]){
    if(!new RegExp("^"+SOURCE+":\\d{1,20}$").test(job.key)||!/^\d{17,20}$/.test(job.userId)||!Number.isSafeInteger(job.warningBefore))continue;
    const r=resolveWarningAppeal(guildId,job);
    await call({action:"complete",key:r.key,userId:r.userId,status:r.status,pointsRemoved:r.pointsRemoved});
   }
  }catch(e){console.warn("Warning appeal relay pending",e.message);}finally{working=false;}
 };
 client.once("ready",()=>{void tick();setInterval(tick,15000).unref();});
}
module.exports={install};
