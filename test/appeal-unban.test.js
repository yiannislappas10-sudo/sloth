const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {authorized,appealUnban}=require('../website/appeal-unban');
const sourceGuild='111111111111111111',targetGuild='222222222222222222',userId='333333333333333333';
test('dedicated secret fails closed',()=>{assert.equal(authorized('', ''),false);assert.equal(authorized('secret','no'),false);assert.equal(authorized('secret','secret'),true);});
test('guild scope and replay protection',async()=>{
 const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'appeal-'));try{
 let calls=0;const args={sourceGuild,targetGuild,dataDir,input:{sourceGuild,targetGuild,userId,roundId:'1',ticketId:'2'},discord:async(p,m)=>{calls++;assert.equal(p,'/guilds/'+targetGuild+'/bans/'+userId);assert.equal(m,'DELETE');},audit:()=>{}};
 assert.equal((await appealUnban({...args,input:{...args.input,targetGuild:sourceGuild}})).status,400);
 assert.equal((await appealUnban(args)).status,200);assert.equal((await appealUnban(args)).status,200);assert.equal(calls,1);
 assert.equal((await appealUnban({...args,input:{...args.input,userId:sourceGuild}})).status,409);
 }finally{await fs.rm(dataDir,{recursive:true,force:true});}
});
test('uncertain Discord failures cannot replay',async()=>{
 const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'appeal-'));try{
 let calls=0;const args={sourceGuild,targetGuild,dataDir,input:{sourceGuild,targetGuild,userId,roundId:'3',ticketId:'2'},discord:async()=>{calls++;throw Error('timeout');},audit:()=>{}};
 assert.equal((await appealUnban(args)).status,502);assert.equal((await appealUnban(args)).status,409);assert.equal(calls,1);
 }finally{await fs.rm(dataDir,{recursive:true,force:true});}
});
