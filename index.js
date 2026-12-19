require("dotenv").config();
const fs = require("fs");
const path = require("path");
const {
  Client,
  GatewayIntentBits,
  Collection,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  PermissionFlagsBits,
} = require("discord.js");
const { checkTarget,canConfirmPending }=require("./moderation/guard");
const { getActionForPoints }=require("./moderation/escalate");
const { releaseTemporaryBan }=require("./moderation/temp-ban");
const { getDueUnbans, clearUnban,getUser,scheduledUnban } = require("./moderation/store.js");
const { OFFENSES } = require("./moderation/config.js");
const { getPending, deletePending } = require("./moderation/pending.js");
const { applyBypassBan, applyPointWarning } = require("./moderation/applyWarn.js");


const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildModeration],
});

require("./moderation/warning-appeals").install(client);
require("./automod").install(client);
// An appeal or other manual release invalidates the old temporary-ban timer.
client.on("guildBanRemove",async ban=>{try{
 if(ban.guild.id!==process.env.GUILD_ID)return;
 const entry=scheduledUnban(ban.guild.id,ban.user.id);if(!entry)return;
 try{await ban.guild.bans.fetch({user:ban.user.id,force:true});}
 catch(e){if(Number(e.code)===10026)clearUnban(entry.guildId,entry.userId,entry.unbanAt);else throw e;}
 }catch(e){console.warn("Could not reconcile removed ban timer",e.code||e.message);}});

async function sendPrideEvent(interaction, eventName) {
  const baseUrl = (process.env.PRIDE_API_URL || "").replace(/\/$/, "");
  const key = process.env.PRIDE_API_KEY;
  if (!baseUrl || !key || !interaction.guildId) return;

  try {
    const response = await fetch(baseUrl + "/event", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pride-Key": key
      },
      body: JSON.stringify({
        guild_id: interaction.guildId,
        user_id: interaction.user.id,
        source_bot: "sloth",
        event: eventName,
        event_id: "sloth:" + interaction.id,
        metadata: { command: interaction.commandName }
      })
    });
    if (!response.ok) console.warn("Pride API returned HTTP " + response.status);
  } catch (error) {
    console.warn("Could not report event to Pride:", error.message);
  }
}

// Load slash commands from /commands
client.commands = new Collection();
const commandsPath = path.join(__dirname, "commands");
const commandFiles = fs.readdirSync(commandsPath).filter((f) => f.endsWith(".js"));

for (const file of commandFiles) {
  const command = require(path.join(commandsPath, file));
  client.commands.set(command.data.name, command);
}

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);

  // Keep the target guild's slash-command list in sync with Sloth's
  // moderation commands. This also removes obsolete rules commands.
  if (process.env.GUILD_ID) {
    try {
      const guild = await client.guilds.fetch(process.env.GUILD_ID);
      const commandData = [...client.commands.values()].map((command) => command.data.toJSON());
      await guild.commands.set(commandData);
      console.log(`Synced ${commandData.length} moderation command(s) to GUILD_ID=${process.env.GUILD_ID}`);
    } catch (err) {
      console.error("Failed to sync guild commands:", err.message);
    }
  }

  const releaseDue=()=>void processDueUnbans().catch(e=>console.warn("Scheduled unban check failed",e.message));
  releaseDue();
  setInterval(releaseDue, 15000).unref(); // then check every 5 minutes
});

// Release expired temporary bans without lifting a later, unrelated ban.
let releasing=false;
async function processDueUnbans(){
 if(releasing)return;releasing=true;
 try{
 for(const entry of getDueUnbans()){
  try{
   const guild=await client.guilds.fetch(entry.guildId);
   if(await releaseTemporaryBan(guild,entry)){
    console.log("Auto-unbanned "+entry.userId+" in guild "+entry.guildId);
    await require("./utils/modlog").sendModLog(client,{action:"Automatic unban",target:entry.userId,moderator:"Sloth",moderatorId:client.user.id,reason:"Temporary ban expired"});
   }
   clearUnban(entry.guildId,entry.userId,entry.unbanAt);
  }catch(err){
   console.error("Failed to auto-unban "+entry.userId+":",err.message);
   if(Number(err.code)===10026)clearUnban(entry.guildId,entry.userId,entry.unbanAt);
  }
 }
 }finally{releasing=false;}
}

client.on("interactionCreate", async (interaction) => {
  try {
    if(!interaction.guildId||interaction.guildId!==process.env.GUILD_ID)return;
    if(interaction.isButton()&&interaction.customId.startsWith("sloth:review:"))return await require("./commands/verification.js").review(interaction);
    if(interaction.isModalSubmit()&&interaction.customId.startsWith("sloth:questionnaire:"))return await require("./commands/verification.js").submitForm(interaction);
    if(interaction.isModalSubmit()&&interaction.customId.startsWith("sloth:decision:"))return await require("./commands/verification.js").modal(interaction);
    if(interaction.isButton()&&interaction.customId==="sloth:verify")return await require("./commands/verification.js").button(interaction);
    // Slash commands
    if (interaction.isChatInputCommand()) {
      void sendPrideEvent(interaction, "command:" + interaction.commandName);
      const command = client.commands.get(interaction.commandName);
      if (!command) return;

      const requiredPermission = {
        ban: PermissionFlagsBits.BanMembers,
        hackban: PermissionFlagsBits.BanMembers,
        unban: PermissionFlagsBits.BanMembers,
        clearwarnings: PermissionFlagsBits.ModerateMembers,
        mute: PermissionFlagsBits.ModerateMembers,
        timeout: PermissionFlagsBits.ModerateMembers,
        unmute: PermissionFlagsBits.ModerateMembers,
        warn: PermissionFlagsBits.ModerateMembers,
        warnings: PermissionFlagsBits.ModerateMembers,
      }[interaction.commandName];

      if (requiredPermission && !interaction.memberPermissions?.has(requiredPermission)) {
        await interaction.reply({
          content: "You can see this command, but you do not have permission to use it.",

        });
        return;
      }

      await command.execute(interaction);
      return;
    }

    // /warn confirmation - "Yes, do it"
    if (interaction.isButton() && interaction.customId.startsWith("warn_confirm:")) {
      const token = interaction.customId.split(":")[1];
      const pendingAction = getPending(token);

      if (!pendingAction) {
        await interaction.reply({
          content: "This confirmation has expired. Please run /warn again.",

        });
        return;
      }
      if(!canConfirmPending(pendingAction,interaction)||!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers))return interaction.reply({content:"Only the original authorized moderator can confirm this warning.",flags:MessageFlags.Ephemeral});
      deletePending(token);

      await interaction.deferUpdate();

      const guild = await client.guilds.fetch(pendingAction.guildId);
      const targetUser = await client.users.fetch(pendingAction.targetUserId);
      const offense = OFFENSES[pendingAction.offenseKey];

      let resultText,applied=false;
      try {
        if(!offense)throw Error("Invalid offense. Run /warn again.");
        const points=getUser(guild.id,targetUser.id).points;
        if(points!==pendingAction.previousPoints)throw Error("Warning points changed. Run /warn again to review the updated action.");
        const tier=offense.bypass?{action:"temp_ban"}:getActionForPoints(points+offense.points);
        if(tier?.action==="temp_ban"&&!interaction.memberPermissions.has(PermissionFlagsBits.BanMembers))throw Error("This warning requires Ban Members permission.");
        await checkTarget(interaction,targetUser.id,{capability:tier?.action==="temp_ban"?"bannable":tier?.action==="timeout"?"moderatable":undefined});
        if(getUser(guild.id,targetUser.id).points!==points)throw Error("Warning points changed. Run /warn again.");
        if (offense.bypass) {
          resultText = await applyBypassBan({
            client,
            guild,
            targetUser,
            offense,
            reason: pendingAction.reason,
            moderatorId: pendingAction.moderatorId,
            moderatorTag: pendingAction.moderatorTag,
          });
        } else {
          resultText = await applyPointWarning({
            client,
            guild,
            targetUser,
            offense,
            reason: pendingAction.reason,
            moderatorId: pendingAction.moderatorId,
            moderatorTag: pendingAction.moderatorTag,
            expectedPoints:points,
          });
        }
        applied=true;
      } catch (err) {
        resultText = `Something went wrong applying this action: ${err.message}`;
      }

      const container = new ContainerBuilder()
        .setAccentColor(0x000000)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(applied?"# WARNING APPLIED":"# WARNING NOT APPLIED"))
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(resultText));

      await interaction.editReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    // /warn confirmation - "No, cancel"
    if (interaction.isButton() && interaction.customId.startsWith("warn_cancel:")) {
      const token = interaction.customId.split(":")[1];
      if(!canConfirmPending(getPending(token),interaction))return interaction.reply({content:"This confirmation expired or belongs to another moderator.",flags:MessageFlags.Ephemeral});
      deletePending(token);

      const container = new ContainerBuilder()
        .setAccentColor(0x000000)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent("# CANCELLED"))
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(new TextDisplayBuilder().setContent("No action was taken."));

      await interaction.update({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }
  } catch (err) {
    console.error("Interaction error:", err);
    if(interaction.isRepliable()&&interaction.deferred&&!interaction.replied){await interaction.editReply({content:"Something went wrong. Check the moderation logs before retrying."}).catch(()=>{});}
    else if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: "Something went wrong. Please try again.",

      });
    }
  }
});

// Do not request a privileged intent unless the application has it enabled.
(async()=>{try{const r=await fetch("https://discord.com/api/v10/oauth2/applications/@me",{headers:{Authorization:"Bot "+process.env.DISCORD_TOKEN},signal:AbortSignal.timeout(8000)});if(r.ok){const app=await r.json();if((Number(app.flags)||0)&((1<<18)|(1<<19))){client.options.intents.add(GatewayIntentBits.MessageContent);console.log("AutoMod message content enabled.");}else console.log("AutoMod content filters require Message Content Intent in the Discord developer portal.");}}catch(e){console.warn("Could not check Message Content Intent; using rate filters.");}await client.login(process.env.DISCORD_TOKEN);})().catch(e=>{console.error("Discord login failed",e.message);process.exit(1);});
