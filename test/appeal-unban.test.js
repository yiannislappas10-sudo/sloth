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
test("action signature cannot be changed and timeout removal is durable",async()=>{
 const i={sourceGuildId:source,caseId:"2",roundId:"9",userId,issuedAt:Date.now(),action:"timeout"},secret="test-secret",sig=crypto.createHmac("sha256",secret).update(signedBody(i)).digest("hex");
 assert.equal(authorized(i,sig,secret),true);assert.equal(authorized({...i,action:"ban"},sig,secret),false);assert.equal(authorized({...i,action:"admin"},sig,secret),false);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"sloth-timeout-"));let until=new Date(Date.now()+600000).toISOString(),patches=0;
 const options={guildId,dataDir:dir,discord:async(p,m,b)=>{assert.match(p,/\/members\//);if(m==="PATCH"){assert.equal(b.communication_disabled_until,null);patches++;until=null;}return {communication_disabled_until:until,roles:[]};},audit:()=>{}};
 try{
  assert.deepEqual(await createAppealUnban(options)(i),{status:"ready"});
  assert.deepEqual(await createAppealUnban(options)(i),{status:"ready"});assert.equal(patches,1);
  until=new Date(Date.now()+1200000).toISOString();
  assert.deepEqual(await createAppealUnban(options)(i),{status:"punishment_changed"});assert.equal(patches,1);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test("jail resolution uses the saved jail identity and restores through automod",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"sloth-jail-"));let record={at:"original",role:"jail"},calls=0;
 const options={guildId,dataDir:dir,discord:async()=>({roles:record?["jail"]:[]}),automod:{jailRecord:()=>record,appealRelease:async(id,at)=>{assert.equal(id,userId);assert.equal(at,"original");record=null;calls++;return {ok:true};}},audit:()=>{}};
 const i={sourceGuildId:source,caseId:"3",roundId:"4",userId,action:"jail"};
 try{assert.deepEqual(await createAppealUnban(options)(i),{status:"ready"});assert.deepEqual(await createAppealUnban(options)(i),{status:"ready"});assert.equal(calls,1);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test("kick appeal never removes an existing ban",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"sloth-kick-"));
 const options={guildId,dataDir:dir,discord:async(p,m)=>{assert.match(p,/\/bans\//);assert.equal(m,undefined);return {reason:"Active ban"};},audit:()=>{}};
 try{assert.deepEqual(await createAppealUnban(options)({sourceGuildId:source,caseId:"3",roundId:"5",userId,action:"kick"}),{status:"punishment_changed"});}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test("invite errors on the first public channel fall back to another",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"sloth-invite-"));let banned=true,attempts=0;
 const g={guild:{id:guildId,system_channel_id:"first"},roles:[{id:guildId,permissions:"1024"}],channels:["first","second"].map(id=>({id,type:0,permission_overwrites:[]}))};
 const discord=async(p,m,b)=>{if(p.includes("/bans/")){if(m==="DELETE"){banned=false;return null;}if(!banned){const e=Error("unknown ban");e.status=404;throw e;}return {reason:"original"};}attempts++;if(p.includes("first")){const e=Error("channel cannot create invite");e.status=400;throw e;}return {code:"fallback"};};
 try{assert.deepEqual(await createAppealUnban({guildId,dataDir:dir,discord,serverInfo:async()=>g,settings:()=>({}),audit:()=>{}})({sourceGuildId:source,caseId:"6",roundId:"7",userId}),{status:"ready",invite:"https://discord.gg/fallback"});assert.equal(attempts,2);assert.equal(banned,false);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test("Discord REST DELETE requests omit JSON content type when there is no body",()=>{
 const source=fs.readFileSync(path.join(__dirname,"../website/server.js"),"utf8");
 const helper=source.slice(source.indexOf("async function discord("),source.indexOf("let guildIdentity"));
 assert.match(helper,/if\(body!==undefined&&body!==null\)headers\["Content-Type"\]="application\/json"/);
 assert.match(helper,/body!==undefined&&body!==null\?\{body:JSON.stringify\(body\)\}/);
});
