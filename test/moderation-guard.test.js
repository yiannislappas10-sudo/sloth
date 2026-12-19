const test=require("node:test"),assert=require("node:assert/strict");
const {checkTarget,canConfirmPending}=require("../moderation/guard"),{createPending,getPending,deletePending}=require("../moderation/pending");
const actor="111111111111111111",target="222222222222222222",owner="333333333333333333",bot="444444444444444444";
function interaction(targetPosition=1,missing=false){
 const members={ [actor]:{id:actor,roles:{highest:{comparePositionTo:r=>5-r.position}}},[target]:{id:target,bannable:true,moderatable:true,roles:{highest:{position:targetPosition}}}};
 return {guildId:"g",guild:{ownerId:owner,members:{fetch:async({user})=>{if(missing&&user===target){const e=Error("Unknown Member");e.code=10007;throw e;}return members[user];}}},user:{id:actor},client:{user:{id:bot}}};
}
test("moderation checks target, role hierarchy, and specifically handles absent hackban targets",async()=>{
 assert.equal((await checkTarget(interaction(),target,{capability:"moderatable"})).id,target);
 await assert.rejects(checkTarget(interaction(5),target),/equal or higher/);
 await assert.rejects(checkTarget(interaction(),owner),/protected/);
 await assert.rejects(checkTarget(interaction(),actor),/protected/);
 assert.equal(await checkTarget(interaction(1,true),target,{allowMissing:true}),null);
 await assert.rejects(checkTarget(interaction(1,true),target),/Unknown Member/);
});
test("warning confirmation is scoped to the original moderator and guild",()=>{
 const token=createPending({moderatorId:actor,guildId:"g"}),p=getPending(token);
 assert.equal(canConfirmPending(p,interaction()),true);
 assert.equal(canConfirmPending(p,{...interaction(),user:{id:target}}),false);
 assert.equal(canConfirmPending(p,{...interaction(),guildId:"another"}),false);
 deletePending(token);assert.equal(getPending(token),undefined);
});
