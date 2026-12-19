const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const { prepareBanNotice } = require("../utils/punishment-notice.js");
const { checkTarget,isId } = require("../moderation/guard.js");
const { clearScheduledUnbans } = require("../moderation/store.js");
const { sendModLog } = require("../utils/modlog.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Ban a member from the server.")
    .setDefaultMemberPermissions(null)
    .addUserOption((o) => o.setName("user").setDescription("Member to ban").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(400)),

  async execute(interaction) {
    const targetUser = interaction.options.getUser("user");
    const reason = interaction.options.getString("reason");

    await interaction.deferReply();

    try{await checkTarget(interaction,targetUser.id,{allowMissing:false,capability:"bannable"});}catch(e){return interaction.editReply(e.message);}
    const finishNotice = await prepareBanNotice(interaction.client, interaction.guild.name, targetUser.id, reason);
    try {
      await interaction.guild.members.ban(targetUser.id, { reason });
    } catch (err) {
      await finishNotice(false);
      await interaction.editReply(`Couldn't ban this user: ${err.message}`);
      return;
    }

    await finishNotice(true);
    clearScheduledUnbans(interaction.guild.id,targetUser.id);

    await sendModLog(interaction.client, {
      action: "🔨 Ban",
      target: `${targetUser.tag} (${targetUser.id})`,
      moderator: `${interaction.user.tag}`,
      moderatorId: interaction.user.id,
      reason,
    });

    await interaction.editReply(`${targetUser.tag} has been banned.`);
  },
};

