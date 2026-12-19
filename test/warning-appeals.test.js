const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto");
const {createWarningQueue,botAuthorized}=require("../website/appeal-warning");
const {authorized,signedBody}=require("../website/appeal-unban");
const source="1578770984046166078",guildId="1529246492332920872",userId="1441030741998702592";
test("warning appeal queue is signed, durable, and removes exactly one eligible warning",()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"warning-appeal-"));
 process.env.DATA_FILE=path.join(dir,"moderation.json");const store=require("../moderation/store"),audit=[];
 const now=Date.now(),i={sourceGuildId:source,caseId:"2",roundId:"3",userId,issuedAt:now,action:"warning",warningBefore:now-1000};
 const sig=crypto.createHmac("sha256","secret").update(signedBody(i)).digest("hex");
 assert.equal(authorized(i,sig,"secret",now),true);assert.equal(authorized({...i,warningBefore:now-2000},sig,"secret",now),false);assert.equal(botAuthorized("secret","wrong"),false);
 try{
  store.addWarning(guildId,userId,{points:2,timestamp:now-2000,reason:"old"});
  store.addWarning(guildId,userId,{points:3,timestamp:now,reason:"new"});
  const queue=createWarningQueue({guildId,dataDir:dir,audit:e=>audit.push(e)});
  assert.deepEqual(queue.enqueue(i),{status:"pending"});
  const [job]=queue.pending();const receipt=store.resolveWarningAppeal(guildId,job);
  assert.equal(receipt.status,"ready");assert.equal(receipt.pointsRemoved,2);assert.equal(store.getUser(guildId,userId).points,3);
  assert.deepEqual(store.resolveWarningAppeal(guildId,job),receipt);assert.equal(store.getUser(guildId,userId).history.length,1);
  assert.deepEqual(queue.complete(receipt),{status:"ready"});assert.deepEqual(queue.complete(receipt),{status:"ready"});assert.equal(audit.length,1);
  assert.deepEqual(queue.enqueue(i),{status:"ready"});assert.equal(queue.pending().length,0);
  store.addWarning(guildId,userId,{points:2,timestamp:now-3000,reason:"another"});
  const job2={key:source+":4",userId,warningBefore:now+1000};
  assert.equal(store.resolveWarningAppeal(guildId,job2).status,"punishment_changed");
  assert.equal(store.getUser(guildId,userId).points,5);
 }finally{fs.rmSync(dir,{recursive:true,force:true});delete process.env.DATA_FILE;}
});
