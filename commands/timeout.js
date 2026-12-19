const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const { notifyPunishment } = require("../utils/punishment-notice.js");
const { checkTarget }=require("../moderation/guard");
const { sendModLog } = require("../utils/modlog.js");

const {parseDuration}=require("../moderation/mute-duration");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("timeout")
    .setDescription("Timeout a member for a set duration.")
    .setDefaultMemberPermissions(null)
    .addUserOption((o) => o.setName("user").setDescription("Member to timeout").setRequired(true))
    .addStringOption(o=>o.setName("duration").setDescription("Custom duration, e.g. 30s, 15m, 2h, 3d, 1w").setRequired(true).setMaxLength(60))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(400)),

  async execute(interaction) {
    const targetUser = interaction.options.getUser("user");
    const durationKey = interaction.options.getString("duration");
    const reason = interaction.options.getString("reason");

    await interaction.deferReply();

    let duration;try{duration=parseDuration(durationKey);}catch(e){return interaction.editReply(e.message);}
    let member;
    try{member=await checkTarget(interaction,targetUser.id,{capability:"moderatable"});}catch(e){return interaction.editReply(e.message);}

    try {
      await member.timeout(duration.ms, reason);
    } catch (err) {
      await interaction.editReply(`Couldn't timeout this user: ${err.message}`);
      return;
    }

    await notifyPunishment(interaction.client, interaction.guild.name, targetUser.id, "timeout", reason, duration.label);

    await sendModLog(interaction.client, {
      action: "⏱️ Timeout",
      target: `${targetUser.tag} (${targetUser.id})`,
      moderator: `${interaction.user.tag}`,
      moderatorId: interaction.user.id,
      reason,
      extra: [{ name: "Duration", value: duration.label, inline: true }],
    });

    await interaction.editReply(`${targetUser.tag} has been timed out for ${duration.label}.`);
  },
};

