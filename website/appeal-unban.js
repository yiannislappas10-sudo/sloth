const crypto=require('node:crypto'), fs=require('node:fs/promises'), path=require('node:path');
const id=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
function authorized(secret,provided){
 return !!secret&&typeof provided==='string'&&crypto.timingSafeEqual(crypto.createHash('sha256').update(secret).digest(),crypto.createHash('sha256').update(provided).digest());
}
async function appealUnban({input,sourceGuild,targetGuild,dataDir,discord,audit}){
 if(!id(sourceGuild)||!id(targetGuild)||input?.sourceGuild!==sourceGuild||input?.targetGuild!==targetGuild||!id(input?.userId)||!/^\d{1,20}$/.test(input?.roundId||'')||!/^\d{1,20}$/.test(input?.ticketId||'')){
  return {status:400,data:{error:'Invalid appeal target or case.'}};
 }
 const dir=path.join(dataDir,'appeal-unbans');await fs.mkdir(dir,{recursive:true});
 // Reserve before calling Discord. Never replay a possibly executed unban after a timeout.
 const file=path.join(dir,sourceGuild+'-'+input.roundId+'.json');
 const entry={userId:input.userId,ticketId:input.ticketId,targetGuild,status:'processing'};
 try{await fs.writeFile(file,JSON.stringify(entry),{flag:'wx',mode:0o600});}
 catch(e){
  if(e.code!=='EEXIST')throw e;
  const previous=JSON.parse(await fs.readFile(file,'utf8'));
  if(previous.userId!==input.userId||previous.ticketId!==input.ticketId||previous.targetGuild!==targetGuild)return {status:409,data:{error:'Appeal identity mismatch.'}};
  if(previous.status==='done')return {status:200,data:{ok:true}};
  return {status:409,data:{error:'Previous execution requires manual verification.'}};
 }
 try{
  try{await discord('/guilds/'+targetGuild+'/bans/'+input.userId,'DELETE',undefined,'Appeal #'+input.ticketId+' vote #'+input.roundId);}
  catch(e){if(e.status!==404||e.discordCode!==10026)throw e;}
  await fs.writeFile(file,JSON.stringify({...entry,status:'done'}),{mode:0o600});
  audit({actor:'system',actorName:'Appeal automation',target:input.userId,event:'appeal.unban',category:'moderation',details:{ticketId:input.ticketId,roundId:input.roundId}});
  return {status:200,data:{ok:true}};
 }catch(e){
  audit({actor:'system',actorName:'Appeal automation',target:input.userId,event:'appeal.unban_failed',category:'moderation',details:{ticketId:input.ticketId,roundId:input.roundId}});
  return {status:502,data:{error:'Unban requires staff verification.'}};
 }
}
module.exports={authorized,appealUnban};
