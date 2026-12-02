// modules/music.js
const { Player, QueueRepeatMode } = require("discord-player");
const { DefaultExtractors } = require("@discord-player/extractor");
const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const ffmpeg = require("ffmpeg-static");
const { execSync } = require("child_process");

if (ffmpeg) {
  process.env.FFMPEG_PATH = ffmpeg;
  try {
    const version = execSync(`"${ffmpeg}" -version`).toString().split("\n")[0];
    console.log(`[FFMPEG CHECK] Ready: ${version}`);
  } catch (err) {
    console.error(
      `[FFMPEG CHECK ERROR]: Unable to execute binary: ${err.message}`,
    );
  }
}

try {
  require("tweetnacl");
  console.log("[CRYPTO CHECK] tweetnacl loaded successfully.");
} catch {
  console.warn(
    "[CRYPTO CHECK] tweetnacl missing. Native encryption fallback may fail.",
  );
}

let player = null;

function getSafeImageUrl(url) {
  if (
    typeof url === "string" &&
    (url.startsWith("http://") || url.startsWith("https://"))
  ) {
    return url;
  }
  return null;
}

async function initMusicPlayer(client) {
  try {
    const cookie = process.env.YOUTUBE_COOKIE || "";

    const ytdlConfig = {
      highWaterMark: 1 << 25,
      quality: "highestaudio",
      filter: "audioonly",
      requestOptions: {
        headers: {
          cookie: cookie,
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      },
    };

    player = new Player(client, {
      deafenOnJoin: true,
      lagMonitor: 1000,
      skipFFmpeg: false,
      ytdlOptions: ytdlConfig,
    });

    // Load extractors with explicit cookie configuration
    await player.extractors.loadMulti(DefaultExtractors, {
      createStream: async (ext, url) => {
        return null;
      },
    });

    // Track playback listener
    player.events.on("playerStart", (queue, track) => {
      const safeThumb = getSafeImageUrl(track.thumbnail);
      const isAutoplay = queue.repeatMode === QueueRepeatMode.AUTOPLAY;

      const playEmbed = new EmbedBuilder()
        .setColor(0x00f3ff)
        .setAuthor({
          name: isAutoplay ? "AUTOPLAY ♾️" : "NOW PLAYING 🎶",
        })
        .setDescription(
          [
            `### ${track.title}`,
            `<a:pixelclockalarm:1571867210018852875> **Duration:** ${track.duration}`,
            `<a:lightyagamiscriptwriting:1571932284230312176> **By:** ${track.author}`,
            ``,
            `<a:djSongParty:1577629083217694850><a:djSongParty:1577629083217694850><a:djSongParty:1577629083217694850>`,
            `-# **Requested By:** ${track.requestedBy}`,
          ].join("\n"),
        );

      if (safeThumb) playEmbed.setThumbnail(safeThumb);

      queue.metadata?.channel?.send({ embeds: [playEmbed] }).catch(() => {});
    });

    // Voice connection and audio player event logging
    player.events.on("connection", (queue) => {
      queue.connection?.on("stateChange", (oldState, newState) => {
        console.log(
          `[VOICE CONNECTION] State changed: ${oldState.status} -> ${newState.status}`,
        );
      });

      const audioPlayer =
        queue.node?.tasks?.audioPlayer || queue.dispatcher?.audioPlayer;

      if (audioPlayer) {
        audioPlayer.on("stateChange", (oldState, newState) => {
          console.log(
            `[AUDIO PLAYER] State: ${oldState.status} -> ${newState.status}`,
          );
        });
        audioPlayer.on("error", (err) => {
          console.error("[AUDIO PLAYER ERROR]:", err.message);
        });
      }
    });

    // Prevent immediate exit when a track finishes or buffers
    player.events.on("emptyQueue", (queue) => {
      setTimeout(() => {
        if (!queue.isPlaying() && queue.tracks.size === 0) {
          queue.metadata?.channel
            ?.send(
              "<:emptybox:1577630897057046548> The queue has ended. Leaving voice channel...",
            )
            .catch(() => {});
          queue.connection?.disconnect();
        }
      }, 5000);
    });

    player.events.on("playerError", (queue, error) => {
      console.error("[MUSIC PLAYER ERROR]:", error?.message || error);
    });

    player.events.on("error", (queue, error) => {
      console.error("[MUSIC GENERAL ERROR]:", error?.message || error);
    });
  } catch (err) {
    console.error("[INIT MUSIC ERROR]:", err);
  }
}

function isAuthorizedToModify(ctx, track) {
  const member = ctx.member;
  const userId = ctx.author?.id || ctx.user?.id;

  const isAdmin =
    member?.permissions?.has(PermissionsBitField.Flags.Administrator) ||
    member?.permissions?.has(PermissionsBitField.Flags.ManageGuild);

  const hasDjRole = member?.roles?.cache?.some(
    (r) => r.name.toLowerCase() === "admin",
  );

  const isRequestor = track?.requestedBy?.id === userId;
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

  const voiceChannel = member?.voice?.channel;
  if (!voiceChannel) {
    await reply(
      "<:redcardpenalty:1571939410977620059> **You must join a voice channel first to use music commands!**",
    );
    return true;
  }

  // PLAY COMMAND
  if (commandName === "play") {
    if (!textInput) {
      await reply(
        "<:redcardpenalty:1571939410977620059> Please provide a song name, YouTube or Spotify link!",
      );
      return true;
    }

    try {
      const cookie = process.env.YOUTUBE_COOKIE || "";

      // Fallback search to SoundCloud if YouTube is raw query without explicit link
      const isDirectYt =
        textInput.includes("youtube.com") || textInput.includes("youtu.be");

      const searchResult = await player.search(textInput, {
        requestedBy: ctx.author,
        searchEngine: isDirectYt ? "youtube" : "soundcloud",
      });

      if (!searchResult || !searchResult.tracks.length) {
        await reply(
          `<:disslike:1572178509265109124> No tracks found matching: **${textInput}**`,
        );
        return true;
      }

      const { track } = await player.play(voiceChannel, searchResult, {
        nodeOptions: {
          metadata: { channel },
          volume: 80,
          bufferingTimeout: 15000,
          leaveOnEmpty: false,
          leaveOnEnd: false,
          leaveOnStop: false,
          disableBiquad: true,
          disableEqualizer: true,
          disableResampler: true,
          disableVolume: false,
          ytdlOptions: {
            quality: "highestaudio",
            highWaterMark: 1 << 25,
            filter: "audioonly",
            requestOptions: {
              headers: {
                cookie: cookie,
                "User-Agent":
                  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
              },
            },
          },
        },
      });

      const isPlaylist = Boolean(searchResult.playlist);
      await reply(
        isPlaylist
          ? `<a:approvedCorrect:1572188241245900890> Enqueued playlist **${searchResult.playlist.title}** (${searchResult.tracks.length} songs)!`
          : `<a:approvedCorrect:1572188241245900890> Added to queue: **${track.title}** [\`${track.duration}\`]`,
      );
      return true;
    } catch (err) {
      console.error("[MUSIC PLAY ERROR]:", err.message);
      if (deleteReply) await deleteReply();
      await channel
        .send(
          "<:redcardpenalty:1571939410977620059> Failed to stream audio. Please verify your link or search query.",
        )
        .catch(() => {});
      return true;
    }
  }

  const queue = player.nodes.get(guild.id);
  const isPlayingOrPaused =
    queue && (queue.isPlaying() || queue.node.isPaused());

  if (!queue || !isPlayingOrPaused) {
    await reply(
      "<:disslike:1572178509265109124> No music is currently playing in this server!",
    );
    return true;
  }

  const currentTrack = queue.currentTrack;

  // AUTOPLAY
  if (commandName === "autoplay") {
    const isAutoplayActive = queue.repeatMode === QueueRepeatMode.AUTOPLAY;
    if (isAutoplayActive) {
      queue.setRepeatMode(QueueRepeatMode.OFF);
      await reply("<a:autoplayoff:1577651434550198412> **Autoplay disabled.**");
    } else {
      queue.setRepeatMode(QueueRepeatMode.AUTOPLAY);
      await reply(
        "<:autoplay:1577643634688393216> **Autoplay enabled!**\n-# **Now sit back and enjoy continuous music <a:djSongParty:1577629083217694850>**",
      );
    }
    return true;
  }

  // PAUSE
  if (commandName === "pause") {
    if (queue.node.isPaused()) {
      await reply(
        "<:redcardpenalty:1571939410977620059> Playback is already paused. Use `/resume`.",
      );
      return true;
    }
    queue.node.pause();
    await reply("<:pause:1577634471157694554> **Playback paused**");
    return true;
  }

  // RESUME
  if (commandName === "resume") {
    if (!queue.node.isPaused()) {
      await reply(
        "<:redcardpenalty:1571939410977620059> Music is already playing!",
      );
      return true;
    }
    queue.node.resume();
    await reply("<:resume:1577634468632596551> **Playback resumed**");
    return true;
  }

  // SKIP
  if (commandName === "skip") {
    if (!isAuthorizedToModify(ctx, currentTrack)) {
      await reply(
        `<:stopsignal:1577634486990934116> **Access Denied:** Only the requester (${currentTrack.requestedBy}) or an **Admin** can skip this track!`,
      );
      return true;
    }
    const skippedTitle = currentTrack?.title || "Track";
    queue.node.skip();
    await reply(
      `Skipped **${skippedTitle}** <:skip:1577635236383031307><:skip:1577635236383031307>`,
    );
    return true;
  }

  // STOP
  if (commandName === "stop") {
    if (!isAuthorizedToModify(ctx, currentTrack)) {
      await reply(
        "<:redcardpenalty:1571939410977620059> Only **Requester** or **Admin** can stop the entire queue!",
      );
      return true;
    }
    queue.delete();
    await reply(
      "<:stopsignal:1577634486990934116> **Playback stopped and queue cleared!**",
    );
    return true;
  }

  // QUEUE
  if (commandName === "queue") {
    const tracks = queue.tracks.toArray();
    const modeBadge =
      queue.repeatMode === QueueRepeatMode.AUTOPLAY
        ? " • <:autoplay:1577643634688393216> ON"
        : "";

    if (!tracks.length) {
      await reply(
        `<a:musicalnotesSong:1577635851876438056> **Now Playing:** ${currentTrack.title}\n*No upcoming songs in queue${modeBadge}*`,
      );
      return true;
    }

    const queueList = tracks
      .slice(0, 10)
      .map((t, idx) => `${idx + 1}. **${t.title}** - \`${t.duration}\``)
      .join("\n");

    const embed = new EmbedBuilder()
      .setColor(0x00f3ff)
      .setTitle(`Music Queue (${tracks.length + 1} Tracks)${modeBadge}`)
      .setDescription(
        [
          `**<a:musicalnotesSong:1577635851876438056> Now Playing:** ${currentTrack.title}`,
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
    const progress = queue.node.createProgressBar({ size: 10 }) || "[LIVE]";
    const safeThumb = getSafeImageUrl(currentTrack.thumbnail);

    const embed = new EmbedBuilder()
      .setColor(0x00f3ff)
      .setTitle("<a:musicalnotesSong:1577635851876438056> Now Playing")
      .setDescription(
        [
          `### ${currentTrack.title}`,
          `> ${progress}`,
          ``,
          `-# <:autoplay:1577643634688393216> **Autoplay:** ${queue.repeatMode === QueueRepeatMode.AUTOPLAY ? "ON" : "OFF"}`,
        ].join("\n"),
      );

    if (safeThumb) embed.setThumbnail(safeThumb);

    await reply({ embeds: [embed] });
    return true;
  }

  // LYRICS
  if (commandName === "lyrics") {
    const targetTitle = textInput || currentTrack?.title;
    const targetArtist = currentTrack?.author || "Unknown Artist";

    if (!targetTitle) {
      await reply(
        "<a:warningAlert:1571926598804971740> No track is currently playing. Provide a title like `/lyrics song:<title>`.",
      );
      return true;
    }

    const safeThumb = getSafeImageUrl(currentTrack?.thumbnail);

    const embed = new EmbedBuilder()
      .setColor(0xffd700)
      .setTitle(`Lyrics • ${targetTitle}`)
      .setAuthor({ name: targetArtist })
      .setDescription(
        [
          `### 🎵 Track Summary`,
          `> **Artist:** ${targetArtist}`,
          `> **Title:** ${targetTitle}`,
          ``,
          `### 📖 Song Overview`,
          `This track features reflective themes and melodic arrangements by ${targetArtist}.`,
          ``,
          `─────────────────────────────`,
          `Full licensed lyrics are viewable directly on search engines:`,
          `👉 [Search on Google](https://www.google.com/search?q=${encodeURIComponent(`${targetTitle} ${targetArtist} lyrics`)})`,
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
        `<:volume:1577640042539651202> Current volume is **${queue.node.volume}%**. Use \`/volume count:<0-100>\` to adjust.`,
      );
      return true;
    }
    queue.node.setVolume(vol);
    await reply(`<:volume:1577640042539651202> Volume adjusted to **${vol}%**`);
    return true;
  }

  // SHUFFLE
  if (commandName === "shuffle") {
    queue.tracks.shuffle();
    await reply(
      "<:shuffle:1577641108689788928> **The queue has been shuffled!**",
    );
    return true;
  }

  return false;
}

module.exports = {
  initMusicPlayer,
  handleMusicCommands,
};
