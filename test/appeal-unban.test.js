const test=require("node:test"),assert=require("node:assert/strict"),crypto=require("node:crypto"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {authorized,signedBody,publicInviteChannels,createAppealUnban}=require("../website/appeal-unban");
const source="1578770984046166078",guildId="1529246492332920872",userId="1441030741998702592";
test("machine authorization binds source, case, round, target and timestamp",()=>{
 const i={sourceGuildId:source,caseId:"2",roundId:"3",userId,issuedAt:Date.now()},secret="test-secret",sig=crypto.createHmac("sha256",secret).update(signedBody(i)).digest("hex");
 assert.equal(authorized(i,sig,secret),true);assert.equal(authorized({...i,userId:"111111111111111111"},sig,secret),false);assert.equal(authorized(i,sig,secret,i.issuedAt+301000),false);assert.equal(authorized(i,"",""),false);
});
test("Sloth unbans first and creates one durable single-use invite; no replay unban",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"sloth-appeal-"));let banned=true,deletes=0,invites=0;
 const g={guild:{id:guildId,system_channel_id:"public"},roles:[{id:guildId,permissions:"1024"}],channels:[{id:"private",type:0,permission_overwrites:[{id:guildId,deny:"1024"}]},{id:"public",type:0,permission_overwrites:[]}]};
 assert.deepEqual(publicInviteChannels(g,"private").map(c=>c.id),["public"]);
 const discord=async(p,m,b)=>{if(p.includes("/bans/")){if(m==="DELETE"){deletes++;banned=false;return null;}if(!banned){const e=Error("Unknown Ban");e.discordCode=10026;throw e;}return {reason:"original"};}
 if(p==="/channels/public/invites"){assert.equal(banned,false);assert.equal(b.max_uses,1);assert.equal(b.unique,true);invites++;return {code:"test-invite"};}throw Error("Unexpected route");};
 const options={guildId,dataDir:dir,discord,serverInfo:async()=>g,settings:()=>({}),audit:()=>{}};
 const i={sourceGuildId:source,caseId:"2",roundId:"3",userId};
 try{
  const result=await createAppealUnban(options)(i);assert.deepEqual(result,{status:"ready",invite:"https://discord.gg/test-invite"});
  const replay=await createAppealUnban(options)(i);assert.deepEqual(replay,result);assert.equal(deletes,1);assert.equal(invites,1);
  banned=true;assert.deepEqual(await createAppealUnban(options)(i),{status:"ban_changed"});assert.equal(deletes,1);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
