// ============================================================
// Simple JSON-file storage. Points and history live here.
//
// IMPORTANT: Railway wipes the container's filesystem on every
// redeploy UNLESS a Volume is attached. Set DATA_FILE (env var) to a
// path inside that volume, e.g. /data/moderation.json, or this file
// (and everyone's warning history) resets every time you push code.
// ============================================================
const fs = require("fs");
const path = require("path");

const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "..", "data", "moderation.json");

function load() {
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    return JSON.parse(raw);
  } catch(e) {
    if(e.code!=="ENOENT")throw e;
    return { users: {}, scheduledUnbans: [] };
  }
}

function save(data) {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(DATA_FILE+".tmp",JSON.stringify(data,null,2),{mode:0o600});
  fs.renameSync(DATA_FILE+".tmp",DATA_FILE);
}

function getUser(guildId, userId) {
  const data = load();
  const key = `${guildId}:${userId}`;
  return data.users[key] || { points: 0, history: [] };
}

// Adds points + a history entry, returns the user's updated record.
function addWarning(guildId, userId, entry) {
  const data = load();
  const key = `${guildId}:${userId}`;
  if (!data.users[key]) data.users[key] = { points: 0, history: [] };
  data.users[key].points += entry.points || 0;
  data.users[key].history.push(entry);
  save(data);
  return data.users[key];
}

function resetUser(guildId, userId) {
  const data = load();
  const key = `${guildId}:${userId}`;
  delete data.users[key];
  save(data);
}

function scheduleUnban(guildId, userId, unbanAt, expectedReason) {
  const data = load();
  data.scheduledUnbans=data.scheduledUnbans.filter(u=>u.guildId!==guildId||u.userId!==userId);
  data.scheduledUnbans.push({ guildId, userId, unbanAt,...(expectedReason?{expectedReason}:{}) });
  save(data);
}

function getDueUnbans(now = Date.now()) {
  const data = load();
  return data.scheduledUnbans.filter((u) => u.unbanAt <= now);
}

function clearUnban(guildId, userId, unbanAt) {
  const data = load();
  data.scheduledUnbans = data.scheduledUnbans.filter(
    (u) => !(u.guildId === guildId && u.userId === userId && u.unbanAt === unbanAt)
  );
  save(data);
}

function clearScheduledUnbans(guildId,userId){const data=load();data.scheduledUnbans=data.scheduledUnbans.filter(u=>u.guildId!==guildId||u.userId!==userId);save(data);}

function scheduledUnban(guildId,userId){return load().scheduledUnbans.find(u=>u.guildId===guildId&&u.userId===userId);}

module.exports = { scheduledUnban, clearScheduledUnbans, getUser, addWarning, resetUser, scheduleUnban, getDueUnbans, clearUnban };


// An appeal receipt is saved atomically with the warning change, before acknowledging the website.
function resolveWarningAppeal(guildId,job){
 const data=load(),key=job.key,userKey=guildId+":"+job.userId;
 if(!data.warningAppeals)data.warningAppeals={};
 const old=data.warningAppeals[key];
 if(old){if(old.userId!==job.userId||old.warningBefore!==job.warningBefore)throw Error("Warning appeal identity mismatch.");return old;}
 const record=data.users[userKey],history=record?.history||[];
 const eligible=history.filter(h=>Number.isSafeInteger(h.timestamp)&&h.timestamp<=job.warningBefore);
 const receipt={key,userId:job.userId,warningBefore:job.warningBefore,status:"not_active",pointsRemoved:0};
 if(eligible.length===1){
  const warning=eligible[0];if(!Number.isInteger(warning.points)||warning.points<=0||record.points<warning.points)receipt.status="punishment_changed";
  else{record.history=history.filter(h=>h!==warning);record.points-=warning.points;receipt.status="ready";receipt.pointsRemoved=warning.points;receipt.revokedWarning=warning;}
 }else if(history.length)receipt.status="punishment_changed";
 data.warningAppeals[key]=receipt;save(data);return receipt;
}
module.exports.resolveWarningAppeal=resolveWarningAppeal;
