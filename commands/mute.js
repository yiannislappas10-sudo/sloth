const { SlashCommandBuilder } = require("discord.js");
const { checkTarget }=require("../moderation/guard");
const { notifyPunishment } = require("../utils/punishment-notice.js");
const { sendModLog } = require("../utils/modlog.js");
const { parseDuration } = require("../moderation/mute-duration.js");

module.exports = {
 data: new SlashCommandBuilder()
  .setName("mute")
  .setDescription("Mute a member using Discord timeout; no mute role needed.")
  .setDefaultMemberPermissions(null)
  .addUserOption(o=>o.setName("user").setDescription("Member to mute").setRequired(true))
  .addStringOption(o=>o.setName("duration").setDescription("Custom duration, e.g. 30s, 15m, 2h, 3d, 1w").setRequired(true).setMaxLength(60))
  .addStringOption(o=>o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(400)),
 async execute(interaction){
  const targetUser=interaction.options.getUser("user"),reason=interaction.options.getString("reason");
  await interaction.deferReply();
  let duration;try{duration=parseDuration(interaction.options.getString("duration"));}catch(e){return interaction.editReply(e.message);}
  let member;
  try{member=await checkTarget(interaction,targetUser.id,{capability:"moderatable"});}catch(e){return interaction.editReply(e.message);}
  try{await member.timeout(duration.ms,reason);}
  catch(err){return interaction.editReply("Couldn't mute this user: "+err.message);}
  await notifyPunishment(interaction.client,interaction.guild.name,targetUser.id,"mute",reason,duration.label);
  await sendModLog(interaction.client,{action:"🔇 Mute",target:targetUser.tag+" ("+targetUser.id+")",moderator:interaction.user.tag,moderatorId:interaction.user.id,reason,extra:[{name:"Duration",value:duration.label,inline:true}]});
  await interaction.editReply(targetUser.tag+" has been muted for "+duration.label+".");
 }
};
