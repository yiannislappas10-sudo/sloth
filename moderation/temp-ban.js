const {randomBytes}=require("node:crypto");
const {parseDuration}=require("./mute-duration");
const {scheduleUnban,clearUnban,clearScheduledUnbans,scheduledUnban}=require("./store");
function banDuration(value){
 if(value==null||/^(permanent|perm)$/i.test(value.trim()))return null;
 const duration=parseDuration(value,365);
 if(duration.ms<60000)throw Error("Temporary bans must be at least one minute.");
 return duration;
}
// Persist a unique ban identifier before applying it. A scheduled release
// must match the original ban, not a later unrelated ban of the same member.
async function applyBan(guild,userId,reason,duration){
 if(!duration){await guild.members.ban(userId,{reason});clearScheduledUnbans(guild.id,userId);return;}
 try{await guild.bans.fetch({user:userId,force:true});throw Error("This user is already banned. Unban them first before applying a new temporary ban.");}
 catch(e){if(Number(e.code)!==10026)throw e;}
 const expectedReason=String(reason).slice(0,400)+" [Sloth temp "+randomBytes(8).toString("hex")+"]",unbanAt=Date.now()+duration.ms;
 scheduleUnban(guild.id,userId,unbanAt,expectedReason);
 try{await guild.members.ban(userId,{reason:expectedReason});}
 catch(e){if([400,403,404].includes(e.status))clearUnban(guild.id,userId,unbanAt);throw e;}
 return unbanAt;
}
async function releaseTemporaryBan(guild,entry){
 // Preexisting warning timers did not include a ban identifier; preserve them.
 if(entry.expectedReason){
  const ban=await guild.bans.fetch({user:entry.userId,force:true});
  if(ban.reason!==entry.expectedReason)return false;
 }
 const current=scheduledUnban(entry.guildId,entry.userId);
 if(!current||current.unbanAt!==entry.unbanAt||current.expectedReason!==entry.expectedReason)return false;
 await guild.members.unban(entry.userId,"Temporary ban expired");
 return true;
}
module.exports={banDuration,applyBan,releaseTemporaryBan};
