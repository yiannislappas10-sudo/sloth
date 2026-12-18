const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),vm=require("node:vm"),{createRequire}=require("node:module");
const guild="100000000000000001",user="100000000000000002",other="100000000000000003";
function fixture(t,memberResponses=[]){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"membership-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.resolve(__dirname,"../website/server.js"),source=fs.readFileSync(file,"utf8"),calls=[];
 const response=(data,status=200)=>new Response(JSON.stringify(data),{status});
 const context={require:createRequire(file),__dirname:path.dirname(file),module:{exports:{}},process:{env:{GUILD_ID:guild,WEBSITE_DATA_DIR:dir,DISCORD_BOT_TOKEN:"test-token",CONTROL_PANEL_BRIDGE_SECRET:"test-key"}},console:{...console,warn(){}},URL,AbortSignal,setTimeout,Buffer,
 fetch:async(url)=>{const p=url.split("/api/v10")[1];calls.push(p);if(p.includes("/members/"))return memberResponses.length?response(...memberResponses.shift()):response({user:{id:user,username:"Owner"},roles:[]});if(p==="/guilds/"+guild+"?with_counts=true")return response({id:guild,owner_id:user});if(p==="/users/"+user)return response({id:user,username:"Owner",discriminator:"0"});return response({code:50013},403);}};
 vm.runInNewContext(source.slice(0,source.lastIndexOf("http.createServer("))+"\nmodule.exports={handle};",context,{filename:file});
 async function request(url,key="test-key"){let status,data;const res={writeHead(s){status=s;},end(b){data=JSON.parse(b);}};await context.module.exports.handle({method:"GET",url,headers:{"x-control-panel-user":user,authorization:"Bearer "+key}},res);return {status,data};}
 return {request,calls};
}
test("owner membership does not depend on channel or role metadata",async t=>{const f=fixture(t);const r=await f.request("/api/me");assert.equal(r.status,200);assert.equal(f.calls.filter(p=>p.includes("/members/")).length,1);assert.ok(!f.calls.some(p=>/\/(roles|channels)$/.test(p)));assert.equal((await f.request("/api/status")).data.owner,true);});
test("unknown member denied; transient Discord failure is not membership denial",async t=>{const f=fixture(t,[[{code:10007},404],[{},503],[{user:{id:other},roles:[]},200]]);assert.equal((await f.request("/api/me")).status,403);assert.equal((await f.request("/api/me")).status,503);assert.equal((await f.request("/api/me")).status,403);});
test("brief rate limit retried; invalid bridge key rejected",async t=>{const f=fixture(t,[[{retry_after:0.01},429]]);assert.equal((await f.request("/api/me")).status,200);assert.equal(f.calls.filter(p=>p.includes("/members/")).length,2);const count=f.calls.length;assert.equal((await f.request("/api/me","wrong")).status,403);assert.equal(f.calls.length,count);});
