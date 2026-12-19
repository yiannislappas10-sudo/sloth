const { SlashCommandBuilder } = require("discord.js");
const { checkTarget }=require("../moderation/guard");
const { notifyPunishment } = require("../utils/punishment-notice.js");
const { sendModLog } = require("../utils/modlog.js");
const { DEFAULT_MINUTES, MAX_MINUTES, muteMinutes } = require("../moderation/mute-duration.js");

module.exports = {
 data: new SlashCommandBuilder()
  .setName("mute")
  .setDescription("Mute a member using Discord timeout; no mute role needed.")
  .setDefaultMemberPermissions(null)
  .addUserOption(o=>o.setName("user").setDescription("Member to mute").setRequired(true))
  .addStringOption(o=>o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(400))
  .addIntegerOption(o=>o.setName("minutes").setDescription("Duration in minutes (default "+DEFAULT_MINUTES+")").setMinValue(1).setMaxValue(MAX_MINUTES)),
 async execute(interaction){
  const targetUser=interaction.options.getUser("user"),reason=interaction.options.getString("reason"),minutes=muteMinutes(interaction.options.getInteger("minutes"));
  await interaction.deferReply();
  let member;
  try{member=await checkTarget(interaction,targetUser.id,{capability:"moderatable"});}catch(e){return interaction.editReply(e.message);}
  try{await member.timeout(minutes*60000,reason);}
  catch(err){return interaction.editReply("Couldn't mute this user: "+err.message);}
  await notifyPunishment(interaction.client,interaction.guild.name,targetUser.id,"mute",reason,minutes+" minutes");
  await sendModLog(interaction.client,{action:"🔇 Mute",target:targetUser.tag+" ("+targetUser.id+")",moderator:interaction.user.tag,moderatorId:interaction.user.id,reason,extra:[{name:"Duration",value:minutes+" minutes",inline:true}]});
  await interaction.editReply(targetUser.tag+" has been muted for "+minutes+" minute(s).");
 }
};
