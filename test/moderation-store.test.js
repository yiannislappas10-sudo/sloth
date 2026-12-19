const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
test("temporary ban schedule replaces obsolete timer, supports cancellation and preserves warning records",()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"sloth-mod-"));process.env.DATA_FILE=path.join(dir,"moderation.json");const store=require("../moderation/store");
 try{
  store.addWarning("g","u",{points:2,reason:"test"});
  store.scheduleUnban("g","u",100);store.scheduleUnban("g","u",200);
  assert.deepEqual(store.getDueUnbans(150),[]);assert.equal(store.getDueUnbans(200).length,1);
  store.clearScheduledUnbans("g","u");assert.equal(store.getDueUnbans(500).length,0);assert.equal(store.getUser("g","u").points,2);
  fs.writeFileSync(process.env.DATA_FILE,"not json");assert.throws(()=>store.getUser("g","u"));
 }finally{fs.rmSync(dir,{recursive:true,force:true});delete process.env.DATA_FILE;}
});
