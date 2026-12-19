const test=require("node:test"),assert=require("node:assert/strict");
const {muteMinutes,MAX_MINUTES}=require("../moderation/mute-duration");
test("mute uses a 10-minute default and Discord timeout duration bounds",()=>{
 assert.equal(muteMinutes(null),10);assert.equal(muteMinutes(60),60);assert.equal(muteMinutes(MAX_MINUTES),40320);
 for(const invalid of [0,-1,1.5,40321,"5"])assert.throws(()=>muteMinutes(invalid));
});
test("custom durations work for mute and timeout, including compound units",()=>{
 const {parseDuration}=require("../moderation/mute-duration");
 assert.deepEqual(parseDuration("30s"),{ms:30000,label:"30 seconds"});
 assert.deepEqual(parseDuration("1h 30m"),{ms:5400000,label:"1 hour 30 minutes"});
 assert.equal(parseDuration("15").ms,900000);
 assert.equal(parseDuration("2d").ms,172800000);
 assert.equal(parseDuration("4w").ms,2419200000);
 for(const input of ["0","0s","29d","5w","1h1h","-2m","1.5h","never","1h junk",null])assert.throws(()=>parseDuration(input));
});
