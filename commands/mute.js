const { SlashCommandBuilder } = require("discord.js");
const { notifyPunishment } = require("../utils/punishment-notice.js");
const { sendModLog } = require("../utils/modlog.js");
const { DEFAULT_MINUTES, MAX_MINUTES, muteMinutes } = require("../moderation/mute-duration.js");

module.exports = {
 data: new SlashCommandBuilder()
  .setName("mute")
  .setDescription("Mute a member using Discord timeout; no mute role needed.")
  .setDefaultMemberPermissions(null)
  .addUserOption(o=>o.setName("user").setDescription("Member to mute").setRequired(true))
  .addStringOption(o=>o.setName("reason").setDescription("Reason").setRequired(true))
  .addIntegerOption(o=>o.setName("minutes").setDescription("Duration in minutes (default "+DEFAULT_MINUTES+")").setMinValue(1).setMaxValue(MAX_MINUTES)),
 async execute(interaction){
  const targetUser=interaction.options.getUser("user"),reason=interaction.options.getString("reason"),minutes=muteMinutes(interaction.options.getInteger("minutes"));
  await interaction.deferReply();
  const member=await interaction.guild.members.fetch(targetUser.id).catch(()=>null);
  if(!member)return interaction.editReply("Couldn't find that member in this server.");
  if(!member.moderatable)return interaction.editReply("Sloth can't mute this member. Check Moderate Members permissions and role hierarchy.");
  const actor=await interaction.guild.members.fetch(interaction.user.id).catch(()=>null);
  if(!actor||member.id===actor.id||(actor.id!==interaction.guild.ownerId&&actor.roles.highest.comparePositionTo(member.roles.highest)<=0))return interaction.editReply("You cannot mute yourself or a member with an equal or higher role.");
  try{await member.timeout(minutes*60000,reason);}
  catch(err){return interaction.editReply("Couldn't mute this user: "+err.message);}
  await notifyPunishment(interaction.client,interaction.guild.name,targetUser.id,"mute",reason,minutes+" minutes");
  await sendModLog(interaction.client,{action:"🔇 Mute",target:targetUser.tag+" ("+targetUser.id+")",moderator:interaction.user.tag,moderatorId:interaction.user.id,reason,extra:[{name:"Duration",value:minutes+" minutes",inline:true}]});
  await interaction.editReply(targetUser.tag+" has been muted for "+minutes+" minute(s).");
 }
};
