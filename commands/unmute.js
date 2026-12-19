const { SlashCommandBuilder } = require("discord.js");
const { MUTED_ROLE_ID } = require("../moderation/config.js");
const { sendModLog } = require("../utils/modlog.js");

module.exports={
 data:new SlashCommandBuilder().setName("unmute").setDescription("Remove a member's Discord timeout (mute).").setDefaultMemberPermissions(null)
  .addUserOption(o=>o.setName("user").setDescription("Member to unmute").setRequired(true)),
 async execute(interaction){
  const targetUser=interaction.options.getUser("user");
  await interaction.deferReply();
  const member=await interaction.guild.members.fetch(targetUser.id).catch(()=>null);
  if(!member)return interaction.editReply("Couldn't find that member in this server.");
  const actor=await interaction.guild.members.fetch(interaction.user.id).catch(()=>null);
  if(!actor||member.id===actor.id||(actor.id!==interaction.guild.ownerId&&actor.roles.highest.comparePositionTo(member.roles.highest)<=0))return interaction.editReply("You cannot unmute yourself or a member with an equal or higher role.");
  // Clear a stale legacy mute role only when it actually exists on the member.
  const legacy=MUTED_ROLE_ID&&member.roles.cache.has(MUTED_ROLE_ID)?member.roles.cache.get(MUTED_ROLE_ID):null;
  const timedOut=member.isCommunicationDisabled();
  if(!timedOut&&!legacy)return interaction.editReply(targetUser.tag+" is not muted.");
  try{
   if(timedOut){if(!member.moderatable)return interaction.editReply("Sloth cannot remove this timeout. Check its permissions and role hierarchy.");await member.timeout(null,"Unmuted by "+interaction.user.tag);}
   if(legacy){if(!legacy.editable||!member.manageable)return interaction.editReply(timedOut?"The timeout was removed, but Sloth cannot remove the old mute role. Check its role hierarchy.":"Sloth cannot remove the old mute role. Check its role hierarchy.");await member.roles.remove(legacy.id,"Unmuted by "+interaction.user.tag);}
  }catch(err){return interaction.editReply("Couldn't fully unmute this user: "+err.message);}
  await sendModLog(interaction.client,{action:"🔊 Unmute",target:targetUser.tag+" ("+targetUser.id+")",moderator:interaction.user.tag,moderatorId:interaction.user.id,reason:"—"});
  await interaction.editReply(targetUser.tag+" has been unmuted.");
 }
};
