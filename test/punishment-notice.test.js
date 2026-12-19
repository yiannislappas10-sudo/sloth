const test=require("node:test"),assert=require("node:assert/strict");
const {punishmentMessage,notifyPunishment,auditPunishments,APPEAL_URL}=require("../utils/punishment-notice");
test("all six punishment notices contain exact appeal invite and suppress mentions",()=>{
 for(const action of ["ban","kick","mute","timeout","jail","warning"]){
  const message=punishmentMessage({guildName:"HVI",action,reason:"@everyone reason",duration:"10 minutes"});
  assert.ok(message.content.includes(APPEAL_URL));assert.ok(message.content.includes("10 minutes"));assert.deepEqual(message.allowedMentions,{parse:[]});
 }
});
test("DM delivery does not undo the punishment if Discord rejects",async()=>{
 let content;
 const ok=await notifyPunishment({users:{fetch:async()=>({send:async m=>{content=m.content}})}},"HVI","123","kick","reason");
 assert.equal(ok,true);assert.ok(content.includes(APPEAL_URL));
 assert.equal(await notifyPunishment({users:{fetch:async()=>({send:async()=>{throw Error("DM blocked")}})}},"HVI","123","ban","reason"),false);
});
test("native audit notices detect kicks, bans, future timeouts and added mute/jail roles; not removal",()=>{
 const types={MemberKick:20,MemberBanAdd:22,MemberUpdate:24,MemberRoleUpdate:25},now=Date.now();
 const get=(action,changes)=>auditPunishments({targetId:"123",action,changes},types,{mute:"muted",jail:"jailed"},now);
 assert.deepEqual(get(20),[{action:"kick"}]);assert.deepEqual(get(22),[{action:"ban"}]);
 assert.equal(get(24,[{key:"communication_disabled_until",new:new Date(now+60000).toISOString()}])[0].action,"timeout");
 assert.deepEqual(get(24,[{key:"communication_disabled_until",new:null}]),[]);
 assert.deepEqual(get(25,[{key:"$add",new:[{id:"muted"}]}]),[{action:"mute"}]);
 assert.deepEqual(get(25,[{key:"$remove",new:[{id:"muted"}]}]),[]);
});
test("ban notice provides link before removal and confirms or cancels truthfully",async()=>{
 const {prepareBanNotice}=require("../utils/punishment-notice");
 let sent,edited;
 const client={users:{fetch:async()=>({send:async payload=>{sent=payload.content;return {edit:async p=>{edited=p.content;}}}})}};
 const finish=await prepareBanNotice(client,"HVI","123","reason");
 assert.match(sent,/proposed ban/);assert.ok(sent.includes(APPEAL_URL));
 await finish(true);assert.match(edited,/has been applied/);assert.ok(edited.includes(APPEAL_URL));
 const cancel=await prepareBanNotice(client,"HVI","123","reason");await cancel(false);assert.match(edited,/not applied/);
});
