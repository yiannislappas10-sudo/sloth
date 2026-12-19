const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const { prepareBanNotice } = require("../utils/punishment-notice.js");
const { checkTarget,isId } = require("../moderation/guard.js");
const { banDuration,applyBan } = require("../moderation/temp-ban");
const { sendModLog } = require("../utils/modlog.js");

module.exports = {
  data: new SlashCommandBuilder()
    .setName("hackban")
    .setDescription("Ban a user by ID, even if they're not currently in the server.")
    .setDefaultMemberPermissions(null)
    .addStringOption((o) => o.setName("userid").setDescription("The user's Discord ID").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(400))
    .addStringOption(o=>o.setName("duration").setDescription("Temporary ban, e.g. 2h, 7d, 4w; blank = permanent").setMaxLength(60)),

  async execute(interaction) {
    const userId = interaction.options.getString("userid");
    const reason = interaction.options.getString("reason");

    await interaction.deferReply();
    let duration;try{duration=banDuration(interaction.options.getString("duration"));}catch(e){return interaction.editReply(e.message);}

    if (!isId(userId)) {
      await interaction.editReply("That doesn't look like a valid Discord user ID.");
      return;
    }

    try{await checkTarget(interaction,userId,{allowMissing:true,capability:"bannable"});}catch(e){return interaction.editReply(e.message);}
    const finishNotice = await prepareBanNotice(interaction.client, interaction.guild.name, userId, reason,duration?.label||"Permanent");
    let unbanAt;
    try {
      unbanAt=await applyBan(interaction.guild,userId,reason,duration);
    } catch (err) {
      await finishNotice(false);
      await interaction.editReply(`Couldn't hackban this ID: ${err.message}`);
      return;
    }

    await finishNotice(true);

    await sendModLog(interaction.client, {
      action: "🔨 Hackban",
      target: `<@${userId}> (${userId})`,
      moderator: `${interaction.user.tag}`,
      moderatorId: interaction.user.id,
      reason,extra:[{name:"Duration",value:duration?.label||"Permanent",inline:true}],
    });

    await interaction.editReply(`User ID \`${userId}\` has been hackbanned.`+(unbanAt?" Automatic unban: <t:"+Math.floor(unbanAt/1000)+":F>.":" Permanent ban."));
  },
};

