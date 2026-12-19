const fs=require("node:fs"),path=require("node:path");
const {accountAgeDays}=require("./automod-rules");
const isId=x=>typeof x==="string"&&/^\d{17,20}$/.test(x);
const V=1024n,S=2048n,H=65536n;
const dangerous=[1,2,3,4,5,7,13,17,28,29,30,40].reduce((mask,bit)=>mask|(1n<<BigInt(bit)),0n);
const message=(title,body,button)=>({flags:32768,allowed_mentions:{parse:[]},components:[{type:17,accent_color:0x193653,components:[{type:10,content:"# "+title},{type:10,content:body},...(button?[{type:1,components:[{type:2,style:1,label:"Open verification ticket",custom_id:"sloth:verify"}]}]:[])]}]});
module.exports=function verification({guildId,dataDir,discord,serverInfo,settings,save,isOwner,can,audit}){
 const file=path.join(dataDir,"verification.json");
 const read=()=>{try{return JSON.parse(fs.readFileSync(file,"utf8"))}catch(e){if(e.code==="ENOENT")return [];throw e;}};
 const write=rows=>{fs.mkdirSync(dataDir,{recursive:true});fs.writeFileSync(file+".tmp",JSON.stringify(rows),{mode:0o600});fs.renameSync(file+".tmp",file)};
 let tail=Promise.resolve();const serial=fn=>{const task=tail.then(fn,fn);tail=task.catch(()=>{});return task};
 const cfg=()=>settings().verification||{};
 async function member(id){if(!isId(id))throw Error("Invalid member ID.");const m=await discord("/guilds/"+guildId+"/members/"+id);if(!m.user||m.user.id!==id||m.user.bot)throw Error("Only current human members can verify.");return {id,username:m.user.global_name||m.user.username,roles:m.roles||[]};}
 async function validate(input){
  const g=await serverInfo(true),channels=await discord("/guilds/"+guildId+"/channels"),roles=g.roles;
  const category=channels.find(c=>c.id===input.category&&c.type===4),panel=channels.find(c=>c.id===input.panelChannel&&c.type===0);
  const role=roles.find(r=>r.id===input.verifiedRole&&r.id!==guildId&&!r.managed);
  const reviewerRoles=[...new Set(Array.isArray(input.reviewerRoles)?input.reviewerRoles:[])];
  if(!category||!panel||!role||!reviewerRoles.length||reviewerRoles.length>15||reviewerRoles.some(id=>id===guildId||!roles.some(r=>r.id===id)))throw Error("Select a category, opener channel, verified role and reviewer roles.");
  if(BigInt(role.permissions)&dangerous)throw Error("Verified role must not have administrative or moderation permissions.");
  const bot=await discord("/users/@me"),botMember=await discord("/guilds/"+guildId+"/members/"+bot.id);
  if(role.position>=Math.max(0,...roles.filter(r=>botMember.roles.includes(r.id)).map(r=>r.position)))throw Error("Sloth's role must be above the verified role.");
  const questionnaire=Array.isArray(input.questionnaire)?input.questionnaire.map(q=>String(q).trim()).filter(Boolean):[];if(questionnaire.length>5||questionnaire.some(q=>q.length>45))throw Error("Use up to 5 questions, each up to 45 characters.");
  return {questionnaire,category:category.id,panelChannel:panel.id,verifiedRole:role.id,reviewerRoles,title:String(input.title||"Verification").slice(0,100),description:String(input.description||"Open a private ticket to get verified.").slice(0,1500),questions:String(input.questions||"Please introduce yourself and provide your Roblox username.").slice(0,1500)};
 }
 async function configure(input){return serial(async()=>{const v=await validate(input),s=settings();const old=s.verification||{};s.verification={...v,panelMessage:old.panelChannel===v.panelChannel?old.panelMessage:null};save(s);return s.verification;});}
 async function publish(){return serial(async()=>{const c=await validate(cfg()),s=settings(),old=s.verification;let m;
  if(old.panelMessage){try{m=await discord("/channels/"+c.panelChannel+"/messages/"+old.panelMessage,"PATCH",message(c.title,c.description,true))}catch(e){if(!String(e.message).includes("404"))throw e;}}
  if(!m)m=await discord("/channels/"+c.panelChannel+"/messages","POST",message(c.title,c.description,true));s.verification={...old,panelMessage:m.id};save(s);return m.id;
 });}
 async function open(id,channelId,answers,questionnaire){return serial(async()=>{const c=await validate(cfg()),m=await member(id);if(channelId&&channelId!==c.panelChannel)throw Error("This verification opener is no longer active.");if(m.roles.includes(c.verifiedRole))throw Error("You already have the verified role.");const rows=read(),old=rows.find(t=>t.userId===id&&t.status==="open");if(old)return old;const qs=c.questionnaire||[];if(qs.length&&(!Array.isArray(questionnaire)||JSON.stringify(qs)!==JSON.stringify(questionnaire)||!Array.isArray(answers)||answers.length!==qs.length||answers.some(a=>typeof a!=="string"||!a.trim()||a.length>400)))throw Error("Please reopen the verification form and answer every question.");const responses=qs.map((q,n)=>({question:q,answer:answers[n].trim()}));if(rows.some(t=>t.userId===id&&t.closedAt&&Date.now()-Date.parse(t.closedAt)<300000))throw Error("Please wait five minutes before opening another ticket.");
 const bot=await discord("/users/@me"),perms=(V|S|H).toString(),overwrites=[{id:guildId,type:0,deny:V.toString()},{id,type:1,allow:perms},{id:bot.id,type:1,allow:(V|S|H|16n).toString()},...c.reviewerRoles.map(r=>({id:r,type:0,allow:perms}))];
 const ch=await discord("/guilds/"+guildId+"/channels","POST",{name:"verify-"+id.slice(-8),type:0,parent_id:c.category,permission_overwrites:overwrites,topic:"Sloth private verification ticket"});
 const t={id:ch.id,userId:id,status:"open",createdAt:new Date().toISOString(),verifiedRole:c.verifiedRole,reviewerRoles:c.reviewerRoles,responses};rows.push(t);write(rows);
 const text=message("Verification ticket", "Member: <@"+id+">\n"+c.questions+"\nStaff: use the buttons below or the dashboard.");
 if(responses.length)for(const r of responses)text.components[0].components.push({type:10,content:"**"+r.question+"**\n"+r.answer});
 text.components[0].components.push({type:1,components:[{type:2,style:3,label:"Approve",custom_id:"sloth:review:approved"},{type:2,style:4,label:"Deny",custom_id:"sloth:review:denied"}]});
 try{await discord("/channels/"+ch.id+"/messages","POST",text);}catch(e){console.error("Verification welcome message failed",e.message);}
 audit({actor:id,event:"verification.opened",target:ch.id,category:"access"});return t;
 });}
 async function decide(id,actor,decision,reason,fromBot=false){return serial(async()=>{if(!["approved","denied"].includes(decision)||!String(reason||"").trim())throw Error("Select approve or deny and enter a reason.");const rows=read(),t=rows.find(x=>x.id===id);if(!t||t.status!=="open")throw Error("Ticket is not open.");await serverInfo(true);const reviewer=await member(actor);if(fromBot?!isOwner(reviewer)&&!reviewer.roles.some(r=>t.reviewerRoles.includes(r)):!can(reviewer,"review_verification",settings()))throw Error("You cannot decide this verification ticket.");if(actor===t.userId)throw Error("You cannot decide your own ticket.");
 const current=await member(t.userId);
 if(decision==="approved"){const validated=await validate({...cfg(),verifiedRole:t.verifiedRole});await discord("/guilds/"+guildId+"/members/"+current.id+"/roles/"+validated.verifiedRole,"PUT",undefined,"Sloth verification approved");}
 t.status=decision;t.reviewer=actor;t.reason=String(reason).trim().slice(0,1000);t.closedAt=new Date().toISOString();write(rows);
 // preserve original ticket, lock applicant from sending; reviewer roles retain access
 try{await discord("/channels/"+t.id+"/permissions/"+t.userId,"PUT",{type:1,allow:(V|H).toString(),deny:S.toString()});await discord("/channels/"+t.id+"/messages","POST",message("Verification "+decision,t.reason));}catch(e){console.error("Verification channel update failed",e.message);}
 audit({actor,event:"verification."+decision,target:t.userId,category:"access",details:{ticket:t.id}});return t;
 });}
 return {cfg,list:()=>read().map(t=>({...t,accountAgeDays:accountAgeDays(t.userId,Date.parse(t.createdAt))})),configure,publish,open,decide,async form(id,channelId){await member(id);const c=cfg();if(channelId&&channelId!==c.panelChannel)throw Error("This verification opener is no longer active.");return {questions:c.questionnaire||[],existing:read().find(t=>t.userId===id&&t.status==="open")?.id||null};}};
};
