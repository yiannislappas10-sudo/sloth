const {randomBytes}=require("node:crypto");
const pending=new Map(),TTL=5*60*1000;
function createPending(data){const now=Date.now();for(const [k,v] of pending)if(now-v.createdAt>=TTL)pending.delete(k);if(pending.size>=1000)pending.delete(pending.keys().next().value);const token=randomBytes(12).toString("hex");pending.set(token,{...data,createdAt:now});return token;}
function getPending(token){const v=pending.get(token);if(!v)return undefined;if(Date.now()-v.createdAt>=TTL){pending.delete(token);return undefined;}return v;}
function deletePending(token){pending.delete(token);}
module.exports={createPending,getPending,deletePending};
