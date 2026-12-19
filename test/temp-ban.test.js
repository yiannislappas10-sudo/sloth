const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
test("temporary bans use durable timers and cannot release an unrelated later ban",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"sloth-ban-"));process.env.DATA_FILE=path.join(dir,"mod.json");
 const {banDuration,applyBan,releaseTemporaryBan}=require("../moderation/temp-ban"),{scheduledUnban}=require("../moderation/store");
 let current=null,unbanned=0;
 const guild={id:"g",bans:{fetch:async()=>{if(current)return {reason:current};const e=Error("Unknown Ban");e.code=10026;throw e;}},members:{ban:async(_,opts)=>{current=opts.reason;},unban:async()=>{unbanned++;current=null;}}};
 try{
  assert.equal(banDuration(null),null);assert.equal(banDuration("permanent"),null);assert.equal(banDuration("90d").ms,7776000000);assert.throws(()=>banDuration("366d"));assert.throws(()=>banDuration("30s"));
  const at=await applyBan(guild,"u","reason",banDuration("2h")),entry=scheduledUnban("g","u");
  assert.equal(entry.unbanAt,at);assert.equal(current,entry.expectedReason);
  current="another ban";assert.equal(await releaseTemporaryBan(guild,entry),false);assert.equal(unbanned,0);
  current=entry.expectedReason;assert.equal(await releaseTemporaryBan(guild,entry),true);assert.equal(unbanned,1);
  await applyBan(guild,"u","new permanent ban",null);assert.equal(scheduledUnban("g","u"),undefined);
 }finally{fs.rmSync(dir,{recursive:true,force:true});delete process.env.DATA_FILE;}
});
