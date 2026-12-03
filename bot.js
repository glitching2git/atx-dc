// bot.js
require("dotenv").config();
const path = require("path");
const express = require("express");
const {
  Client,
  GatewayIntentBits,
  Partials,
  Events,
  MessageFlags,
  PermissionsBitField,
} = require("discord.js");

// Services & Models
const {
  connectDB,
  getOrCreateDiscordUser,
  DiscordUser,
  logActivity,
} = require("./services/database");
const UserProfile = require("./models/UserProfile");

const { loadAppEmojis, EMOJIS } = require("./config/emojis");
const { registerNitroMimic } = require("./nitro-mimic");
const {
  trackMemberBehavior,
  generateRefinedAiResponse,
} = require("./services/conversationEngine");

// Modular Handlers
const {
  activeGames,
  activeLobbies,
  buildRestartRow,
  attachRestartCollector,
  handleGameCommands,
} = require("./modules/games");
const {
  evaluateMathGuess,
  isValidDictionaryWord,
  evaluateLyricGuess,
} = require("./modules/gameEngines");
const { handleSocialCommands } = require("./modules/social");
const { handleUtilityCommands } = require("./modules/utility");
const { handleIdentityCommands } = require("./modules/identity");
const {
  initLavalink,
  handleMusicCommands,
  getLavalink,
} = require("./modules/music");

process.on("unhandledRejection", (reason) =>
  console.error(
    "[Process Guard] Unhandled Rejection:",
    reason?.message || reason,
  ),
);
process.on("uncaughtException", (error) =>
  console.error("[Process Guard] Uncaught Exception:", error?.message || error),
);

connectDB();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
  ],
  partials: [Partials.Channel, Partials.Message],
});

const app = express();
const PORT = process.env.PORT || 3000;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.render("docs", {
    botName: "ARIX",
    version: "2.5.0",
    serverCount: client?.guilds?.cache?.size || 1,
    latency: client?.ws?.ping || 24,
  });
});

app.get("/health", (_, res) => {
  res.json({
    status: "online",
    service: "ARIX Terminal Core",
    guilds: client?.guilds?.cache?.size || 0,
    timestamp: new Date().toISOString(),
  });
});

app.listen(PORT, () => {
  console.log(`[HTTP CORE] Cyber Terminal running on port ${PORT}`);
});

async function executeCommand(ctx) {
  await getOrCreateDiscordUser(ctx.author, ctx.member);

  // 1. Music (Lavalink)
  const musicHandled = await handleMusicCommands(ctx);
  if (musicHandled) return;

  // 2. Mini-Games
  const gameHandled = await handleGameCommands(ctx);
  if (gameHandled) return;

  // 3. Social Commands
  const socialHandled = await handleSocialCommands(ctx);
  if (socialHandled) return;

  // 4. AI & Utilities
  const utilHandled = await handleUtilityCommands(ctx);
  if (utilHandled) return;

  // 5. Identity & Moderation
  await handleIdentityCommands(ctx);
}

client.once(Events.ClientReady, async () => {
  console.log(`[DISCORD] ATX Bot is live as ${client.user.tag}`);
  client.user.setActivity("ATX Discord Server ⚔️ 24/7", { type: 3 });

  await loadAppEmojis(client);
  initLavalink(client);
  registerNitroMimic(client);
});

// Forward gateway voice updates to Lavalink
client.on("raw", (data) => {
  const manager = getLavalink();
  if (manager) {
    manager.sendRawData(data);
  }
});

// Slash Command Handler
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === "nitro") return;

  const isPrivate =
    interaction.commandName === "secret" ||
    interaction.commandName === "report";

  try {
    if (!interaction.deferred && !interaction.replied) {
      await interaction.deferReply({
        flags: isPrivate ? [MessageFlags.Ephemeral] : undefined,
      });
    }
  } catch (e) {
    return;
  }

  const targetUser = interaction.options.getUser("target");
  const timeOption = interaction.options.getString("time");
  const reminderOption = interaction.options.getString("reminder");

  const textInput =
    interaction.options.getString("query") ||
    interaction.options.getString("song") ||
    interaction.options.getString("prompt") ||
    interaction.options.getString("topic") ||
    interaction.options.getString("text") ||
    interaction.options.getString("category") ||
    reminderOption;

  const numberInput =
    interaction.options.getInteger("count") ||
    interaction.options.getInteger("hours");

  try {
    await executeCommand({
      commandName: interaction.commandName,
      author: interaction.user,
      member: interaction.member,
      channel: interaction.channel,
      guild: interaction.guild,
      args: timeOption ? [timeOption, reminderOption].filter(Boolean) : [],
      targetUser,
      textInput,
      numberInput,
      client,
      isSlash: true,
      deleteReply: () => interaction.deleteReply().catch(() => {}),
      reply: async (payload) => {
        try {
          const body =
            typeof payload === "string" ? { content: payload } : payload;
          if (interaction.deferred || interaction.replied) {
            return await interaction.editReply(body);
          }
          return await interaction.reply(body);
        } catch (err) {
          try {
            const body =
              typeof payload === "string" ? { content: payload } : payload;
            return await interaction.followUp(body);
          } catch (followErr) {}
        }
      },
      deleteOriginal: null,
    });
  } catch (fatalErr) {
    console.error(
      `[EXEC ERROR on /${interaction.commandName}]:`,
      fatalErr.message,
    );
    await interaction.deleteReply().catch(() => {});
  }
});

// Chat Message Handler
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;

  trackMemberBehavior(message).catch(() => {});

  const content = message.content.trim();
  const lower = content.toLowerCase();

  // Mini-Games Evaluation
  if (activeGames.has(message.channel.id)) {
    const game = activeGames.get(message.channel.id);
    const text = message.content.trim();

    // 1. Stopgame handling
    if (lower === "!stopgame" || lower === "/stopgame") {
      const hostId = game.startedBy || game.playerList?.[0];
      const isAdmin =
        message.member?.permissions?.has(
          PermissionsBitField.Flags.Administrator,
        ) ||
        message.member?.permissions?.has(PermissionsBitField.Flags.ManageGuild);

      if (hostId && hostId !== message.author.id && !isAdmin) {
        return message.reply(
          `### <:redcardpenalty:1571939410977620059> Access Denied\n> Only the host (<@${hostId}>) or Admin can stop this round!`,
        );
      }

      clearTimeout(game.timer);
      if (game.activeMsg) game.activeMsg.delete().catch(() => {});
      activeGames.delete(message.channel.id);

      const reveal =
        game.puzzle?.song ||
        game.solution ||
        game.answer ||
        game.secret ||
        (game.target ? `Target: ${game.target}` : "N/A");

      return message.reply(
        `### <:idcDonotCare:1571805403786772500> Mini-game halted by ${message.author}\n-# The answer was **\`${reveal}\`**`,
      );
    }

    // 2. LYRIC CIPHER EVALUATION
    if (game.type === "lyriccipher") {
      const match = evaluateLyricGuess(text, game.puzzle);
      if (match) {
        if (game.isSolving) return;
        game.isSolving = true;
        clearTimeout(game.timer);
        activeGames.delete(message.channel.id);

        await message.react("<a:approvedCorrect:1572188241245900890>");

        const updatedUser = await DiscordUser.findOneAndUpdate(
          { discordId: message.author.id },
          { $inc: { botBalance: match.ep, "gameStats.totalGamesPlayed": 1 } },
          { returnDocument: "after" },
        );

        await UserProfile.findOneAndUpdate(
          { userId: message.author.id },
          { $inc: { botBalance: match.ep } },
        ).catch(() => {});

        await logActivity({
          author: message.author,
          channel: message.channel,
          guild: message.guild,
          activityType: "MINI_GAME_WIN",
          details: {
            gameType: "lyriccipher",
            matchType: match.type,
            reward: match.ep,
          },
        });

        const winMsg = await message.reply({
          content: [
            `### <a:djSongParty:1577629083217694850> Cipher Cracked, ${message.author}!`,
            `> Identified **${match.type}**: **\`${match.label}\`**`,
            `<a:moneybagcoin:1571920822694715492> **+${match.ep} EP** credited! • New Balance: **${(updatedUser?.botBalance || 0).toLocaleString()} EP** ${EMOJIS.bid}`,
            ``,
            `🎵 **Track:** \`${game.puzzle.song}\` • **Artist:** \`${game.puzzle.artist}\` • **Album:** \`${game.puzzle.album}\``,
          ].join("\n"),
          components: [
            buildRestartRow("lyriccipher", game.puzzle.category.toLowerCase()),
          ],
        });

        return attachRestartCollector(
          winMsg,
          message.channel,
          "lyriccipher",
          client,
          game.puzzle.category.toLowerCase(),
        );
      }
    }

    // 3. Guess Number Evaluation
    if (game.type === "guessnumber") {
      const guess = parseInt(text, 10);
      if (!isNaN(guess) && guess >= 1 && guess <= 100) {
        if (guess === game.secret) {
          if (game.isSolving) return;
          game.isSolving = true;
          clearTimeout(game.timer);
          activeGames.delete(message.channel.id);

          await message.react("<:dartTarget:1576106812229427240>" || "🎯");
          const updatedUser = await DiscordUser.findOneAndUpdate(
            { discordId: message.author.id },
            { $inc: { botBalance: 75, "gameStats.totalGamesPlayed": 1 } },
            { returnDocument: "after" },
          );

          await UserProfile.findOneAndUpdate(
            { userId: message.author.id },
            { $inc: { botBalance: 75 } },
          ).catch(() => {});

          const winMsg = await message.reply({
            content: `### <a:gomapowerFire:1571908665399582852> **${message.author}** guessed the exact number **${game.secret}** \n-# <:moneyPaisaPurse:1571805482392227870> **+75 EP** credited! • New Bal: **${(updatedUser?.botBalance || 0).toLocaleString()} EP**`,
            components: [buildRestartRow("guessnumber")],
          });
          return attachRestartCollector(
            winMsg,
            message.channel,
            "guessnumber",
            client,
          );
        } else if (guess < game.secret) {
          await message.react("<:greenarrowup:1576128774309806281>" || "🔼");
        } else {
          await message.react("<:redarrowdown:1576128771394642090>" || "🔽");
        }
      }
    }

    // 4. Math Rush Evaluation
    if (game.type === "mathrush") {
      if (evaluateMathGuess(text, game.numbers, game.target)) {
        if (game.isSolving) return;
        game.isSolving = true;
        clearTimeout(game.timer);
        activeGames.delete(message.channel.id);

        const updatedUser = await DiscordUser.findOneAndUpdate(
          { discordId: message.author.id },
          { $inc: { botBalance: 75, "gameStats.totalGamesPlayed": 1 } },
          { returnDocument: "after" },
        );

        await UserProfile.findOneAndUpdate(
          { userId: message.author.id },
          { $inc: { botBalance: 75 } },
        ).catch(() => {});

        const winMsg = await message.reply({
          content: `### <:crownKingBoss:1571805491124764733> **${message.author}** correctly formed the equation: **\`${text} = ${game.target}\`**!\n-# <:moneyPaisaPurse:1571805482392227870> **+75 EP** credited! • New Bal: **${(updatedUser?.botBalance || 0).toLocaleString()} EP**`,
          components: [buildRestartRow("mathrush")],
        });
        return attachRestartCollector(
          winMsg,
          message.channel,
          "mathrush",
          client,
        );
      }
    }

    // 5. Anagram Evaluation
    if (game.type === "anagram") {
      const cleanWord = text.toUpperCase().replace(/[^A-Z]/g, "");
      if (cleanWord.length >= game.minLen && !game.solvedWords.has(cleanWord)) {
        const pool = [...game.letters];
        let validLetters = true;
        for (const char of cleanWord) {
          const idx = pool.indexOf(char);
          if (idx === -1) {
            validLetters = false;
            break;
          }
          pool.splice(idx, 1);
        }

        if (validLetters && isValidDictionaryWord(cleanWord)) {
          game.solvedWords.add(cleanWord);
          const reward =
            cleanWord.length >= 6 ? 80 : cleanWord.length === 5 ? 40 : 20;

          await DiscordUser.findOneAndUpdate(
            { discordId: message.author.id },
            { $inc: { botBalance: reward, "gameStats.totalGamesPlayed": 1 } },
          );

          await UserProfile.findOneAndUpdate(
            { userId: message.author.id },
            { $inc: { botBalance: reward } },
          ).catch(() => {});

          const currentTotal =
            (game.scores.get(message.author.id) || 0) + reward;
          game.scores.set(message.author.id, currentTotal);

          await message.react("<:like:1572178511446151259>" || "✨");
          if (game.activeMsg) await game.activeMsg.delete().catch(() => {});

          const acknowledgment = `<a:approvedCorrect:1572188241245900890> **${message.author.username}** claimed **${cleanWord}** (+${reward} EP)!`;
          const newEmbed = buildAnagramEmbed(
            game.letters,
            game.minLen,
            acknowledgment,
            Array.from(game.solvedWords),
          );
          const newMsg = await message.channel.send({ embeds: [newEmbed] });
          game.activeMsg = newMsg;
        }
      }
    }

    // 6. Arena Continuous Games
    if (["unscramble", "fasttype", "quiz"].includes(game.type)) {
      const cleanGuess = lower
        .replace(/[^a-z0-9\s]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      const cleanTarget = (game.answer || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, "")
        .replace(/\s+/g, " ")
        .trim();

      if (cleanGuess === cleanTarget || `the ${cleanGuess}` === cleanTarget) {
        if (game.isSolving) return;
        game.isSolving = true;
        clearTimeout(game.timer);

        const updatedUser = await DiscordUser.findOneAndUpdate(
          { discordId: message.author.id },
          { $inc: { "gameStats.totalGamesPlayed": 1, botBalance: 50 } },
          { returnDocument: "after" },
        );

        await UserProfile.findOneAndUpdate(
          { userId: message.author.id },
          { $inc: { botBalance: 50 } },
        ).catch(() => {});

        await message.reply(
          `### <a:sparklesstars:1571929733770383521> Correct, ${message.author}!\n-# **+50 EP** credited! • New Bal: **${(updatedUser?.botBalance || 0).toLocaleString()} EP**`,
        );
        return;
      }
    }
  }

  // Conversational response
  let isReplyingToBot = false;
  if (message.reference && message.reference.messageId) {
    try {
      const referencedMsg = await message.channel.messages.fetch(
        message.reference.messageId,
      );
      if (referencedMsg && referencedMsg.author.id === client.user.id) {
        isReplyingToBot = true;
      }
    } catch (e) {}
  }

  const botMentioned = message.mentions.has(client.user.id);
  const containsBotName = /\b(ai arix|arix ai|arix|ai)\b/i.test(content);

  if (
    !content.startsWith("!") &&
    (botMentioned || isReplyingToBot || containsBotName)
  ) {
    let cleanPrompt = content
      .replace(new RegExp(`<@!?${client.user.id}>`, "g"), "")
      .replace(/\b(ai arix|arix ai|arix|ai)\b/gi, "")
      .trim();

    if (!cleanPrompt) {
      return message.reply(
        "### Need assistance <:cutie:1571805401194823730>?\n-# Ask anything or explore **/help**!",
      );
    }

    await message.channel.sendTyping().catch(() => {});
    try {
      const response = await generateRefinedAiResponse(message, cleanPrompt);
      if (response) {
        return message.reply(
          response.length > 2000 ? response.slice(0, 1990) + "..." : response,
        );
      }
    } catch (err) {
      console.error("[CONVERSATION ERROR]:", err.message);
    }
    return;
  }

  // Prefix commands
  if (content.startsWith("!")) {
    const args = content.slice(1).trim().split(/\s+/);
    const commandName = args.shift().toLowerCase();
    const targetUser = message.mentions.users.first() || null;

    await executeCommand({
      commandName,
      author: message.author,
      member: message.member,
      channel: message.channel,
      guild: message.guild,
      args,
      targetUser,
      textInput: args.join(" "),
      numberInput: parseInt(args[0], 10) || null,
      client,
      isSlash: false,
      deleteReply: () => {},
      reply: (payload) => message.reply(payload),
      deleteOriginal: () => message.delete().catch(() => {}),
    });
  }
});

const botToken = process.env.DISCORD_BOT_TOKEN || process.env.DISCORD_TOKEN;
client.login(botToken);
