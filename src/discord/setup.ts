import {
  ChannelType,
  DiscordAPIError,
  PermissionFlagsBits as P,
  type ChatInputCommandInteraction,
  type Guild,
  type TextChannel,
} from "discord.js";
import { UserError } from "../common.js";
import type { Store } from "../database.js";
import { privateLog } from "./logs.js";
import { safeRole } from "./member.js";
import { panel } from "./account.js";
import { setupStatus } from "./design.js";
const lfTopic =
  "Use /lf to find BedWars teammates. Hula removes regular messages. Contact the author directly.";

export function slotName(input: string) {
  const s = input.trim().replace(/^(fkdr:\d+),(\d+)$/, "$1.$2");
  if (/^(verified|unverified|tagged|tag:(S|BC|CC|CONF|RN|C))$/.test(s))
    return s;
  const match = /^(stars|fkdr):(\d{1,7}(?:\.\d{1,4})?)$/.exec(s);
  if (!match || (match[1] === "stars" && !Number.isInteger(Number(match[2]))))
    throw new UserError(
      "Invalid slot. Use verified, unverified, stars:0, fkdr:0, tagged or a supported tag code.",
    );
  return match[1] + ":" + Number(match[2]);
}
async function textChannel(g: Guild, id: string) {
  const ch = await g.channels.fetch(id);
  if (ch?.type !== ChannelType.GuildText)
    throw new UserError("Choose a server text channel.");
  return ch;
}
export function checkSend(ch: TextChannel, history = false) {
  const me = ch.guild.members.me;
  if (
    !me ||
    !ch
      .permissionsFor(me)
      .has([
        P.ViewChannel,
        P.SendMessages,
        P.EmbedLinks,
        ...(history ? [P.ReadMessageHistory, P.AttachFiles] : []),
      ])
  )
    throw new UserError(
      "Hula needs View Channel, Send Messages and Embed Links here. Verification also needs Read Message History and Attach Files.",
    );
}
export async function setup(
  i: ChatInputCommandInteraction<"cached">,
  store: Store,
) {
  const g = i.guild,
    opts = i.options,
    sub = opts.getSubcommand(),
    cfg = store.guild(g.id),
    maps = store.mappings(g.id);
  function confirm(reason: string) {
    if (!opts.getBoolean("confirm"))
      throw new UserError(reason + " Repeat with confirm:true to proceed.");
  }
  if (sub === "logs") {
    const id = opts.getChannel("channel")?.id;
    if (cfg.log_channel && id !== cfg.log_channel)
      confirm("This changes the log destination.");
    if (id) {
      if ([cfg.panel_channel, cfg.lf_channel].includes(id))
        throw new UserError("Use a separate staff channel.");
      privateLog(await textChannel(g, id));
    }
    store.db
      .prepare("UPDATE guilds SET log_channel=? WHERE guild=?")
      .run(id ?? null, g.id);
    return id
      ? "Private events enabled in <#" + id + ">."
      : "Private events disabled.";
  }
  if (sub === "status")
    return setupStatus(cfg, maps, opts.getInteger("page") ?? 1);
  if (sub === "roles") {
    const slot = slotName(opts.getString("slot", true)),
      picked = opts.getRole("role");
    const previous = maps.find((m) => m.active && m.slot === slot);
    if (previous && previous.role !== picked?.id)
      confirm("This replaces or retires " + slot + ".");
    if (picked) {
      const r = safeRole(await g.roles.fetch(picked.id));
      if (
        r.id === cfg.notify_role ||
        maps.some((m) => m.role === r.id && m.slot !== slot)
      )
        throw new UserError(
          "This role already has a different purpose in Hula.",
        );
      if (slot === "tagged" || slot.startsWith("tag:")) {
        if (r.hoist !== (slot === "tagged")) {
          confirm("This changes role hoisting.");
          await r.setHoist(slot === "tagged");
        }
      }
    }
    if (
      slot === "verified" &&
      cfg.lf_channel &&
      previous?.role !== picked?.id
    ) {
      const channel = await textChannel(g, cfg.lf_channel);
      if (previous && g.roles.cache.has(previous.role))
        await channel.permissionOverwrites.edit(previous.role, {
          ViewChannel: null,
        });
      if (picked)
        await channel.permissionOverwrites.edit(picked.id, {
          ViewChannel: true,
          SendMessages: true,
          ReadMessageHistory: true,
          UseApplicationCommands: true,
        });
    }
    store.transaction(() => {
      store.db
        .prepare("UPDATE mappings SET active=0 WHERE guild=? AND slot=?")
        .run(g.id, slot);
      if (picked)
        store.db
          .prepare("INSERT OR REPLACE INTO mappings VALUES (?,?,?,1)")
          .run(g.id, slot, picked.id);
    });
    return (
      "Saved " +
      slot +
      ". Members receive changes on their next synchronization."
    );
  }
  if (sub === "verification") {
    const ch = await textChannel(g, opts.getChannel("channel", true).id);
    if (cfg.panel_channel && cfg.panel_channel !== ch.id)
      confirm("This disables the old panel.");
    checkSend(ch, true);
    if (ch.id === cfg.lf_channel || ch.id === cfg.log_channel)
      throw new UserError("Choose a separate verification channel.");
    let old;
    if (ch.id === cfg.panel_channel && cfg.panel_message) {
      try {
        old = await ch.messages.fetch(cfg.panel_message);
      } catch (e) {
        if (!(e instanceof DiscordAPIError && e.code === 10008)) throw e;
      }
    }
    const payload = panel();
    const message = old
      ? await old.edit({
          ...payload,
          embeds: [],
          content: null,
          attachments: [],
        })
      : await ch.send(payload);
    store.db
      .prepare(
        "UPDATE guilds SET panel_channel=?,panel_message=? WHERE guild=?",
      )
      .run(ch.id, message.id, g.id);
    return "Verification panel ready in <#" + ch.id + ">.";
  }
  if (sub !== "matchmaking")
    throw new UserError("Register the current Hula commands and try again.");
  const verified = maps.find((m) => m.active && m.slot === "verified");
  if (!verified) throw new UserError("Map the verified role first.");
  safeRole(await g.roles.fetch(verified.role));
  const notify = opts.getRole("notify");
  if (
    notify &&
    (notify.id === g.id ||
      notify.managed ||
      !notify.mentionable ||
      maps.some((m) => m.role === notify.id))
  )
    throw new UserError("Select a separate, mentionable opt-in role.");
  const channelId = opts.getChannel("channel")?.id ?? cfg.lf_channel,
    me = await g.members.fetchMe();
  if (
    (cfg.notify_role && cfg.notify_role !== notify?.id) ||
    (cfg.lf_channel && cfg.lf_channel !== channelId)
  )
    confirm("This changes the LF channel or replaces or disables alerts.");
  if (notify) safeRole(await g.roles.fetch(notify.id));
  const allow = [
    P.ViewChannel,
    P.SendMessages,
    P.EmbedLinks,
    P.ReadMessageHistory,
  ];
  let ch: TextChannel;
  if (channelId) {
    ch = await textChannel(g, channelId);
    if (ch.id === cfg.panel_channel || ch.id === cfg.log_channel)
      throw new UserError("Choose a separate LF channel.");
    const permissions = ch.permissionsFor(me);
    if (!permissions.has(P.ManageMessages))
      throw new UserError(
        "Grant Hula Manage Messages in the LF channel and rerun setup.",
      );
    if (ch.topic !== lfTopic && !permissions.has(P.ManageChannels))
      throw new UserError("Grant Hula Manage Channels to update the LF topic.");
    if (
      ch.permissionOverwrites.cache.some(
        (o) =>
          o.allow.has(P.ViewChannel, false) &&
          ![verified.role, me.id, g.id].includes(o.id),
      )
    )
      throw new UserError(
        "Remove extra View Channel grants from the dedicated LF channel, then rerun setup.",
      );
    await ch.permissionOverwrites.edit(me, {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true,
      EmbedLinks: true,
    });
    await ch.permissionOverwrites.edit(g.roles.everyone, {
      ViewChannel: false,
    });
    await ch.permissionOverwrites.edit(verified.role, {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true,
      UseApplicationCommands: true,
    });
    if (ch.topic !== lfTopic) await ch.setTopic(lfTopic);
  } else {
    if (!me.permissions.has([P.ManageChannels, P.ManageMessages]))
      throw new UserError(
        "Creating the LF channel requires Manage Channels and Manage Messages. You can also configure an existing channel with these permissions.",
      );
    ch = await g.channels.create({
      name: "looking-for-party",
      topic: lfTopic,
      type: ChannelType.GuildText,
      permissionOverwrites: [
        { id: g.id, deny: [P.ViewChannel, P.SendMessages] },
        {
          id: verified.role,
          allow: [
            P.ViewChannel,
            P.SendMessages,
            P.ReadMessageHistory,
            P.UseApplicationCommands,
          ],
        },
        { id: me.id, allow },
      ],
    });
  }
  checkSend(ch);
  if (!ch.permissionsFor(me).has(P.ManageMessages))
    throw new UserError(
      "Grant Hula Manage Messages in the LF channel and rerun setup.",
    );
  store.db
    .prepare("UPDATE guilds SET lf_channel=?,notify_role=? WHERE guild=?")
    .run(ch.id, notify?.id ?? null, g.id);
  return "Matchmaking ready in <#" + ch.id + ">.";
}
