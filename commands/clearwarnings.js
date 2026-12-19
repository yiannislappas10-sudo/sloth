const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const { checkTarget }=require("../moderation/guard");
const { resetUser } = require("../moderation/store.js");
const { sendModLog } = require("../utils/modlog.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("clearwarnings")
    .setDescription("Reset a member's warning points and history to zero.")
    .setDefaultMemberPermissions(null)
    .addUserOption((o) => o.setName("user").setDescription("Member to clear").setRequired(true)),

  async execute(interaction) {
    const targetUser = interaction.options.getUser("user");
    await interaction.deferReply({flags:MessageFlags.Ephemeral});
    try{await checkTarget(interaction,targetUser.id,{allowMissing:true});resetUser(interaction.guild.id,targetUser.id);}catch(e){return interaction.editReply(e.message);}

    await sendModLog(interaction.client, {
      action: "🧹 Warnings Cleared",
      target: `${targetUser.tag} (${targetUser.id})`,
      moderator: `${interaction.user.tag}`,
      moderatorId: interaction.user.id,
      reason: "—",
    });

    await interaction.editReply({
      content: `${targetUser.tag}'s warning points have been reset to 0.`,

    });
  },
};

