const { getActionForPoints } = require("./escalate.js");
const { addWarning, scheduleUnban, clearScheduledUnbans, getUser } = require("./store.js");
const { notifyPunishment, prepareBanNotice } = require("../utils/punishment-notice.js");
const { sendModLog } = require("../utils/modlog.js");

// Extreme / evasion offenses - bypass the point ladder, ban immediately.
async function applyBypassBan({ client, guild, targetUser, offense, reason, moderatorId, moderatorTag }) {
  const permanent = offense.bypass === "permanent_ban";
  const finishNotice=await prepareBanNotice(client,guild.name,targetUser.id,offense.label+": "+reason,permanent?"Permanent":"Until lifted");
  try{await guild.members.ban(targetUser.id, { reason: `${offense.label}: ${reason}` });}
  catch(e){await finishNotice(false);throw e;}
  await finishNotice(true);
  clearScheduledUnbans(guild.id,targetUser.id);

  await sendModLog(client, {
    action: permanent ? "🔨 Permanent Ban" : "🔨 Immediate Ban",
    target: `${targetUser.tag} (${targetUser.id})`,
    moderator: moderatorTag,
    moderatorId,
    reason,
  });

  return `${targetUser.tag} has been ${permanent ? "permanently" : "immediately"} banned.`;
}

// Normal point-based path - adds points, applies whatever the new total's
// escalation tier calls for, DMs the user, and logs it.
async function applyPointWarning({ client, guild, targetUser, offense, reason, moderatorId, moderatorTag, expectedPoints }) {
  const member = await guild.members.fetch(targetUser.id).catch(() => null);

  if(expectedPoints!==undefined&&getUser(guild.id,targetUser.id).points!==expectedPoints)throw Error("Warning points changed. Run /warn again.");
  const record = addWarning(guild.id, targetUser.id, {
    offense: offense.label,
    points: offense.points,
    reason,
    moderatorId,
    timestamp: Date.now(),
  });

  const tier = getActionForPoints(record.points);
  let banNoticeDelivered=false;
  let actionTaken = "No automatic action (below first threshold).";

  if (tier) {
    if (tier.action === "timeout" && member) {
      try {
        await member.timeout(tier.durationMs, reason);
        actionTaken = tier.label;
      } catch (err) {
        actionTaken = `${tier.label} (failed to apply: ${err.message})`;
      }
    } else if (tier.action === "temp_ban") {
      const finishNotice=await prepareBanNotice(client,guild.name,targetUser.id,reason,tier.label);
      let banned=false;
      try {
        await guild.members.ban(targetUser.id, { reason: `${tier.label}: ${reason}` });
        banned=true;
        scheduleUnban(guild.id, targetUser.id, Date.now() + tier.durationMs);
        actionTaken = tier.label;
      } catch (err) {
        actionTaken = banned?tier.label+" (automatic release scheduling failed)":`${tier.label} (failed to apply: ${err.message})`;
      }
      banNoticeDelivered=await finishNotice(banned,"Warning: "+offense.label+" | Total points: "+record.points+" | Action: "+actionTaken);

    } else {
      actionTaken = tier.action==="timeout"?"Timeout not applied: member unavailable":tier.label; // verbal/written warning
    }
  }

  if(!banNoticeDelivered)await notifyPunishment(client,guild.name,targetUser.id,"warning",reason,undefined,
    "Offense: "+offense.label+" | Total points: "+record.points+" | Action: "+actionTaken);

  await sendModLog(client, {
    action: `⚠️ Warning — ${offense.label}`,
    target: `${targetUser.tag} (${targetUser.id})`,
    moderator: moderatorTag,
    moderatorId,
    reason,
    extra: [
      { name: "Points added", value: `${offense.points}`, inline: true },
      { name: "Total points", value: `${record.points}`, inline: true },
      { name: "Action taken", value: actionTaken },
    ],
  });

  return `Warned ${targetUser.tag}. Total points: **${record.points}**. Action taken: **${actionTaken}**.`;
}

module.exports = { applyBypassBan, applyPointWarning };

