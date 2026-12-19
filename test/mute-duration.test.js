const test=require("node:test"),assert=require("node:assert/strict");
const {muteMinutes,MAX_MINUTES}=require("../moderation/mute-duration");
test("mute uses a 10-minute default and Discord timeout duration bounds",()=>{
 assert.equal(muteMinutes(null),10);assert.equal(muteMinutes(60),60);assert.equal(muteMinutes(MAX_MINUTES),40320);
 for(const invalid of [0,-1,1.5,40321,"5"])assert.throws(()=>muteMinutes(invalid));
});
