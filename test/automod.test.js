const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),make=require("../website/automod"),{tracker,detect}=require("../automod");
const id=n=>String(100000000000000000n+BigInt(n));
test("spam threshold and time window",()=>{const hit=tracker();assert.equal(hit("a",0,3,5),false);assert.equal(hit("a",1000,3,5),false);assert.equal(hit("b",1000,3,5),false);assert.equal(hit("a",6000,3,5),false);assert.equal(hit("a",6100,3,5),false);assert.equal(hit("a",6200,3,5),true);});
test("jail persists roles, honors hierarchy, and restores after settings changes",async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"jail-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const guildId=id(1),owner=id(2),bot=id(3),target=id(4),intruder=id(5),jail=id(6),regular=id(7),botRole=id(8),managed=id(9);
 const roles=[{id:guildId,position:0,permissions:"0"},{id:jail,position:1,permissions:"1024"},{id:regular,position:2,permissions:"1024"},{id:botRole,position:10,permissions:String(268435456n|1099511627776n)},{id:managed,position:1,permissions:"0",managed:true}];
 const members={[owner]:[],[bot]:[botRole],[target]:[regular,managed],[intruder]:[]},s={};const calls=[];
 const discord=async(p,m="GET",b)=>{if(p==="/users/@me")return {id:bot};const user=p.split("/").pop();if(m==="PATCH"){if(b.roles){calls.push(b.roles);members[user]=b.roles;}else calls.push(b.communication_disabled_until);}return {user:{id:user,bot:user===bot},roles:members[user]};};
 const service=make({guildId,dataDir:dir,discord,serverInfo:async()=>({guild:{owner_id:owner},roles}),settings:()=>s,save:x=>Object.assign(s,x),isOwner:u=>u.id===owner,audit:()=>{}});
 const conf={enabled:true,count:6,seconds:5,minutes:10,exemptRoles:[],jailRole:jail,jailStaffRoles:[]};
 await assert.rejects(service.configure({...conf,jailRole:botRole}),/non-privileged/);await service.configure(conf);
 await assert.rejects(service.jail(intruder,target,"jail","test"),/permission/);
 await service.jail(owner,target,"jail","test");assert.deepEqual(calls[0],[managed,jail]);
 await service.configure({...conf,jailRole:""});await service.jail(owner,target,"unjail","test");assert.deepEqual(calls[1],[managed,regular]);
 await service.configure({...conf,jailMinutes:10,ladder:[2,5],ladderDays:7,mentionLimit:3});await service.jail(owner,target,"jail","temporary");
 const file=path.join(dir,"jail.json"),record=JSON.parse(fs.readFileSync(file,"utf8"));assert.ok(record[target].expiresAt);record[target].expiresAt=new Date(0).toISOString();fs.writeFileSync(file,JSON.stringify(record));await service.releaseDue();assert.deepEqual(calls[3],[managed,regular]);
 assert.equal((await service.strike(target,id(10),"rate")).minutes,2);assert.equal((await service.strike(target,id(10),"rate")).ok,false);assert.equal((await service.strike(target,id(11),"mentions")).minutes,5);
});

test("advanced detection matches actual domains and repeated messages, not lookalike domains",()=>{const hit=tracker(),dup=tracker(),c={mentionLimit:3,duplicateLimit:2,blockedDomains:["bad.example"],count:20,seconds:10},msg={author:{id:"a"},mentions:{users:new Set(),roles:new Set(),everyone:false},content:"https://bad.example.evil.test"};assert.equal(detect(c,msg,hit,dup,0),null);msg.content="https://sub.bad.example/path";assert.equal(detect(c,msg,hit,dup,1),"domain");msg.content=" repeated ";assert.equal(detect(c,msg,hit,dup,2),null);msg.content="REPEATED";assert.equal(detect(c,msg,hit,dup,3),"duplicate");msg.mentions.users=new Set([1,2,3]);assert.equal(detect(c,msg,hit,dup,4),"mentions");});

test("simulation uses saved rules without mutating state and account-age/raid windows are bounded",()=>{
 const {simulate,accountAgeDays,raidTracker}=require("../website/automod-rules");
 const config={enabled:true,count:3,seconds:5,minutes:10,ladder:[10,30],mentionLimit:0,duplicateLimit:0,blockedDomains:[]};
 const sample={content:"hello",count:3,seconds:1,mentions:0,previous:1};
 assert.deepEqual(simulate(config,sample),{enabled:true,reason:"rate",minutes:30});
 assert.equal(simulate(config,{...sample,count:2}).reason,null);
 assert.equal(simulate({...config,enabled:false},sample).enabled,false);
 const now=Date.now(),id=String(BigInt(now-10*86400000-1420070400000)<<22n);
 assert.equal(accountAgeDays(id,now),10);
 const raid=raidTracker(),r={raidSeconds:10,raidCount:3,raidDuration:1};
 assert.equal(raid(10000,r).active,false);assert.equal(raid(11000,r).active,false);assert.deepEqual(raid(12000,r),{started:true,active:true});assert.equal(raid(73000,r).active,false);
});
