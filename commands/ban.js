const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const { prepareBanNotice } = require("../utils/punishment-notice.js");
const { checkTarget,isId } = require("../moderation/guard.js");
const { banDuration,applyBan } = require("../moderation/temp-ban");
const { sendModLog } = require("../utils/modlog.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Ban a member from the server.")
    .setDefaultMemberPermissions(null)
    .addUserOption((o) => o.setName("user").setDescription("Member to ban").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(400))
    .addStringOption(o=>o.setName("duration").setDescription("Temporary ban, e.g. 2h, 7d, 4w; blank = permanent").setMaxLength(60)),

  async execute(interaction) {
    const targetUser = interaction.options.getUser("user");
    const reason = interaction.options.getString("reason");

    await interaction.deferReply();
    let duration;try{duration=banDuration(interaction.options.getString("duration"));}catch(e){return interaction.editReply(e.message);}

    try{await checkTarget(interaction,targetUser.id,{allowMissing:false,capability:"bannable"});}catch(e){return interaction.editReply(e.message);}
    const finishNotice = await prepareBanNotice(interaction.client, interaction.guild.name, targetUser.id, reason,duration?.label||"Permanent");
    let unbanAt;
    try {
      unbanAt=await applyBan(interaction.guild,targetUser.id,reason,duration);
    } catch (err) {
      await finishNotice(false);
      await interaction.editReply(`Couldn't ban this user: ${err.message}`);
      return;
    }

    await finishNotice(true);

    await sendModLog(interaction.client, {
      action: "🔨 Ban",
      target: `${targetUser.tag} (${targetUser.id})`,
      moderator: `${interaction.user.tag}`,
      moderatorId: interaction.user.id,
      reason,extra:[{name:"Duration",value:duration?.label||"Permanent",inline:true}],
    });

    await interaction.editReply(`${targetUser.tag} has been banned.`+(unbanAt?" Automatic unban: <t:"+Math.floor(unbanAt/1000)+":F>.":" Permanent ban."));
  },
};

