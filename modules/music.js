// modules/music.js
const { LavalinkManager } = require("lavalink-client");
const { EmbedBuilder, PermissionsBitField } = require("discord.js");

let lavalink = null;

function getSafeImageUrl(url) {
  if (
    typeof url === "string" &&
    (url.startsWith("http://") || url.startsWith("https://"))
  ) {
    return url;
  }
  return null;
}

function formatDuration(ms) {
  if (!ms || isNaN(ms)) return "00:00";
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000)
    .toString()
    .padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function initLavalink(client) {
  lavalink = new LavalinkManager({
    nodes: [
      {
        authorization: "youshallnotpass",
        host: "lavalink.jirayu.net",
        port: 443,
        secure: true,
        id: "Node-Jirayu",
        retryAmount: 5,
        retryDelay: 3000,
        requestOptions: {
          rejectUnauthorized: false,
        },
      },
      {
        authorization: "https://discord.gg/serenetia",
        host: "lavalink.serenetia.com",
        port: 443,
        secure: true,
        id: "Node-Serenetia",
        retryAmount: 5,
        retryDelay: 3000,
        requestOptions: {
          rejectUnauthorized: false,
        },
      },
    ],
    sendToShard: (guildId, payload) => {
      const guild = client.guilds.cache.get(guildId);
      if (guild) guild.shard.send(payload);
    },
    client: {
      id: client.user.id,
      username: client.user.username,
    },
    autoSkip: true,
    playerOptions: {
      defaultSearchPlatform: "ytsearch",
      onDisconnect: {
        autoReconnect: true,
        destroyPlayer: false,
      },
    },
  });

  lavalink.nodeManager.on("connect", (node) => {
    console.log(`[LAVALINK] Connected successfully to node: ${node.id}`);
  });

  lavalink.nodeManager.on("error", (node, error) => {
    console.error(`[LAVALINK] Node ${node.id} error:`, error.message);
  });

  lavalink.on("trackStart", (player, track) => {
    const channel = client.channels.cache.get(player.textChannelId);
    if (!channel) return;

    const safeThumb = getSafeImageUrl(track.info.artworkUrl);
    const duration = formatDuration(track.info.duration);

    const playEmbed = new EmbedBuilder()
      .setColor(0x00f3ff)
      .setAuthor({
        name: player.get("autoplay") ? "AUTOPLAY ♾️" : "NOW PLAYING 🎶",
      })
      .setDescription(
        [
          `### ${track.info.title}`,
          `<a:pixelclockalarm:1571867210018852875> **Duration:** \`${duration}\``,
          ``,
          `<a:djSongParty:1577629083217694850><a:djSongParty:1577629083217694850><a:djSongParty:1577629083217694850><a:djSongParty:1577629083217694850><a:djSongParty:1577629083217694850><a:djSongParty:1577629083217694850><a:djSongParty:1577629083217694850><a:djSongParty:1577629083217694850><a:djSongParty:1577629083217694850>`,
          `-# **Requested By:** <@${track.userData?.requesterId || client.user.id}>`,
        ].join("\n"),
      );

    if (safeThumb) playEmbed.setThumbnail(safeThumb);
    channel.send({ embeds: [playEmbed] }).catch(() => {});
  });

  // Autoplay and Queue End Lifecycle
  lavalink.on("queueEnd", async (player) => {
    const channel = client.channels.cache.get(player.textChannelId);

    if (player.get("autoplay")) {
      const playedHistory = new Set();
      if (player.queue.previous && Array.isArray(player.queue.previous)) {
        player.queue.previous.forEach((t) => {
          if (t?.info?.identifier) playedHistory.add(t.info.identifier);
        });
      }
      if (player.queue.current?.info?.identifier) {
        playedHistory.add(player.queue.current.info.identifier);
      }

      const seedTrack = player.queue.previous?.[0] || player.queue.current;

      if (seedTrack?.info?.identifier) {
        try {
          const res = await player.search(
            {
              query: `https://www.youtube.com/watch?v=${seedTrack.info.identifier}&list=RD${seedTrack.info.identifier}`,
            },
            { id: client.user.id },
          );

          if (res?.tracks?.length > 0) {
            const nextTrack = res.tracks.find(
              (t) =>
                !playedHistory.has(t.info.identifier) &&
                t.info.title.toLowerCase() !==
                  seedTrack.info.title.toLowerCase(),
            );
            const chosenTrack = nextTrack || res.tracks[1] || res.tracks[0];

            if (chosenTrack) {
              chosenTrack.userData = { requesterId: client.user.id };
              await player.queue.add(chosenTrack);
              return await player.play();
            }
          }
        } catch (err) {
          console.error("[AUTOPLAY ERROR]:", err.message);
        }
      }
    }

    if (channel) {
      channel
        .send(
          "<:emptybox:1577630897057046548> The queue has ended. Leaving vc rn!\n-# **I can't sit here idle like you, use \`!autoplay\`**",
        )
        .catch(() => {});
    }
    player.destroy();
  });

  lavalink.init({ id: client.user.id, username: client.user.username });
}

function isAuthorizedToModify(ctx, player) {
  const member = ctx.member;
  const userId = ctx.author?.id || ctx.user?.id;

  const isAdmin =
    member?.permissions?.has(PermissionsBitField.Flags.Administrator) ||
    member?.permissions?.has(PermissionsBitField.Flags.ManageGuild);

  const hasDjRole = member?.roles?.cache?.some(
    (r) => r.name.toLowerCase() === "admin",
  );
  const isRequestor = player?.queue?.current?.userData?.requesterId === userId;

  return Boolean(isAdmin || hasDjRole || isRequestor);
}

async function handleMusicCommands(ctx) {
  const {
    commandName,
    member,
    channel,
    guild,
    textInput,
    numberInput,
    reply,
    deleteReply,
  } = ctx;

  const musicCommands = [
    "play",
    "autoplay",
    "pause",
    "resume",
    "skip",
    "stop",
    "queue",
    "nowplaying",
    "np",
    "lyrics",
    "volume",
    "shuffle",
  ];
  if (!musicCommands.includes(commandName)) return false;

  // 1. Verify User is in a Voice Channel
  const userVoiceChannel = member?.voice?.channel;
  if (!userVoiceChannel) {
    await reply(
      "<:redcardpenalty:1571939410977620059> **You must join a voice channel first to use music commands!**",
    );
    return true;
  }

  // 2. Prevent Cross-Channel Hijacking
  const botVoiceChannelId =
    guild.members.me?.voice?.channelId ||
    lavalink?.getPlayer(guild.id)?.voiceChannelId;

  if (botVoiceChannelId && userVoiceChannel.id !== botVoiceChannelId) {
    await reply(
      `<:stopsignal:1577634486990934116> **You must be in <#${botVoiceChannelId}> to use music commands!**\n-# The bot is already playing for people in that channel.`,
    );
    return true;
  }

  // PLAY
  if (commandName === "play") {
    if (!textInput) {
      await reply(
        "<:redcardpenalty:1571939410977620059> **Please provide a song name or link!**\n-# Why are you so nab <a:questionmark:1572172749525221396>",
      );
      return true;
    }

    try {
      let player = lavalink.getPlayer(guild.id);
      const isNewPlayer = !player;

      if (!player) {
        player = await lavalink.createPlayer({
          guildId: guild.id,
          voiceChannelId: userVoiceChannel.id,
          textChannelId: channel.id,
          selfDeaf: true,
          selfMute: false,
          volume: 100,
        });
      }

      // Connect if not connected
      if (!player.connected) {
        await player.connect();

        if (isNewPlayer || !player.voice?.token) {
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
      }

      const res = await player.search(
        { query: textInput },
        { requesterId: ctx.author.id },
      );

      if (!res || !res.tracks.length) {
        await reply(
          `<:disslike:1572178509265109124> No tracks found matching: **${textInput}**`,
        );
        return true;
      }

      if (res.loadType === "playlist") {
        for (const track of res.tracks) {
          track.userData = { requesterId: ctx.author.id };
        }
        await player.queue.add(res.tracks);
        if (!player.playing && !player.paused) {
          await player.play();
        }

        await reply(
          `<a:approvedCorrect:1572188241245900890> Enqueued playlist **${res.playlist?.title || "Playlist"}** (${res.tracks.length} songs)!`,
        );
      } else {
        const track = res.tracks[0];
        track.userData = { requesterId: ctx.author.id };
        await player.queue.add(track);

        if (!player.playing && !player.paused) {
          await player.play();
        }

        const duration = formatDuration(track.info.duration);
        await reply(
          `<a:approvedCorrect:1572188241245900890> Added to queue: **${track.info.title}** [\`${duration}\`]`,
        );
      }
      return true;
    } catch (err) {
      console.error("[LAVALINK PLAY ERROR]:", err.message);
      if (deleteReply) await deleteReply();
      await channel
        .send(
          "<:redcardpenalty:1571939410977620059> Failed to stream track **Try again!**",
        )
        .catch(() => {});
      return true;
    }
  }

  const player = lavalink.getPlayer(guild.id);
  if (
    !player ||
    (!player.playing && !player.paused && player.queue.tracks.length === 0)
  ) {
    await reply(
      "<:disslike:1572178509265109124> No music is currently playing!",
    );
    return true;
  }

  const currentTrack = player.queue.current;

  // AUTOPLAY
  if (commandName === "autoplay") {
    const isAutoplay = Boolean(player.get("autoplay"));
    player.set("autoplay", !isAutoplay);

    await reply(
      !isAutoplay
        ? "<:autoplay:1577643634688393216> **Autoplay enabled!**\n-# **Sit back and enjoy music <a:djSongParty:1577629083217694850><a:djSongParty:1577629083217694850>**"
        : "<a:autoplayoff:1577651434550198412> **Autoplay disabled**\n-# Thinking yourself a **DJ**?",
    );
    return true;
  }

  // PAUSE
  if (commandName === "pause") {
    if (player.paused) {
      await reply(
        "<:redcardpenalty:1571939410977620059> Playback is already paused. Use `/resume` nab",
      );
      return true;
    }
    await player.pause();
    await reply("<:pause:1577634471157694554> **Playback paused**");
    return true;
  }

  // RESUME
  if (commandName === "resume") {
    if (!player.paused) {
      await reply(
        "<:redcardpenalty:1571939410977620059> Music is already playing nab!",
      );
      return true;
    }
    await player.resume();
    await reply("<:resume:1577634468632596551> **Playback resumed**");
    return true;
  }

  // SKIP
  if (commandName === "skip") {
    if (!isAuthorizedToModify(ctx, player)) {
      await reply(
        `<:stopsignal:1577634486990934116> **NOOB** Only the requester or an **Admin** can skip this track!`,
      );
      return true;
    }

    const title = currentTrack?.info?.title || "Track";

    try {
      if (player.queue.tracks.length > 0) {
        await player.skip();
      } else if (player.get("autoplay")) {
        await player.stop();
      } else {
        await player.stop();
      }

      await reply(
        `Skipped **${title}** <:skip:1577635236383031307><:skip:1577635236383031307>`,
      );
    } catch (skipErr) {
      console.warn("[SKIP GUARD]:", skipErr.message);
      await player.stop().catch(() => {});
      await reply(
        `Skipped **${title}** <:skip:1577635236383031307><:skip:1577635236383031307>`,
      );
    }
    return true;
  }

  // STOP
  if (commandName === "stop") {
    if (!isAuthorizedToModify(ctx, player)) {
      await reply(
        "<:redcardpenalty:1571939410977620059> Only **Requester** or **Admin** can stop the entire queue!",
      );
      return true;
    }
    player.set("autoplay", false);
    player.destroy();
    await reply(
      "<:stopsignal:1577634486990934116> **Playback stopped and queue cleared!**",
    );
    return true;
  }

  // QUEUE
  if (commandName === "queue") {
    const tracks = player.queue.tracks;
    const modeBadge = player.get("autoplay")
      ? " • <:autoplay:1577643634688393216> ON"
      : "";

    if (!tracks.length) {
      await reply(
        `<a:musicalnotesSong:1577635851876438056> **Now Playing:** ${currentTrack?.info?.title || "None"}\n*No upcoming songs in queue${modeBadge}*`,
      );
      return true;
    }

    const queueList = tracks
      .slice(0, 10)
      .map(
        (t, idx) =>
          `${idx + 1}. **${t.info.title}** - \`${formatDuration(t.info.duration)}\``,
      )
      .join("\n");

    const embed = new EmbedBuilder()
      .setColor(0x00f3ff)
      .setTitle(`Music Queue (${tracks.length + 1} Tracks)${modeBadge}`)
      .setDescription(
        [
          `**<a:musicalnotesSong:1577635851876438056> Now Playing:** ${currentTrack?.info?.title}`,
          ``,
          `### Up Next:`,
          queueList,
          tracks.length > 10
            ? `\n*...and ${tracks.length - 10} more tracks <a:musicalnotesSong:1577635851876438056>*`
            : "",
        ].join("\n"),
      );

    await reply({ embeds: [embed] });
    return true;
  }

  // NOW PLAYING
  if (commandName === "nowplaying" || commandName === "np") {
    if (!currentTrack) {
      await reply(
        "<:disslike:1572178509265109124> Nothing is currently playing.",
      );
      return true;
    }

    const safeThumb = getSafeImageUrl(currentTrack.info.artworkUrl);
    const pos = formatDuration(player.position);
    const dur = formatDuration(currentTrack.info.duration);

    const embed = new EmbedBuilder()
      .setColor(0x00f3ff)
      .setTitle("<a:musicalnotesSong:1577635851876438056> Now Playing")
      .setDescription(
        [
          `### [${currentTrack.info.title}](${currentTrack.info.uri})`,
          `> \`[${pos} / ${dur}]\``,
          ``,
          `-# <:autoplay:1577643634688393216> **Autoplay:** ${player.get("autoplay") ? "ON" : "OFF"}`,
        ].join("\n"),
      );

    if (safeThumb) embed.setThumbnail(safeThumb);
    await reply({ embeds: [embed] });
    return true;
  }

  // VOLUME
  if (commandName === "volume") {
    const vol = numberInput;
    if (vol === null || isNaN(vol) || vol < 0 || vol > 100) {
      await reply(
        `<:volume:1577640042539651202> Current volume is **${player.volume}%**. Use \`/volume count:<0-100>\` to adjust.`,
      );
      return true;
    }
    await player.setVolume(vol);
    await reply(`<:volume:1577640042539651202> Volume adjusted to **${vol}%**`);
    return true;
  }

  // SHUFFLE
  if (commandName === "shuffle") {
    player.queue.shuffle();
    await reply(
      "<:shuffle:1577641108689788928> **The queue has been shuffled!**",
    );
    return true;
  }

  return false;
}

module.exports = {
  initLavalink,
  handleMusicCommands,
  getLavalink: () => lavalink,
};