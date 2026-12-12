import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  DiscordAPIError,
  PermissionFlagsBits as P,
  type ChatInputCommandInteraction,
  type Guild,
  type TextChannel,
} from "discord.js";
import { UserError } from "../common.js";
import type { Store } from "../database.js";
import { safeRole } from "./member.js";
import { purple } from "../modules/matchmaking.js";
export const panel = {
  embeds: [
    {
      color: purple,
      title: "Verify your Minecraft account",
      description:
        "Join hypixel.net and add your Discord username in your Hypixel social settings. Then select Verify and enter your Minecraft IGN. Hula will update your nickname, BedWars roles and available Urchin roles.",
    },
  ],
  components: [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId("hula:verify")
        .setLabel("Verify")
        .setStyle(ButtonStyle.Primary),
    ),
  ],
};
export function slotName(input: string) {
  const s = input.trim();
  if (/^(verified|tagged|tag:(S|BC|CC|CONF|RN|C))$/.test(s)) return s;
  const match = /^(stars|fkdr):(\d{1,7}(?:\.\d{1,4})?)$/.exec(s);
  if (!match || (match[1] === "stars" && !Number.isInteger(Number(match[2]))))
    throw new UserError(
      "Invalid slot. Use verified, stars:0, fkdr:0, tagged or a supported tag code.",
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
        ...(history ? [P.ReadMessageHistory] : []),
      ])
  )
    throw new UserError(
      "Hula needs View Channel, Send Messages and Embed Links here. Verification also needs Read Message History.",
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
    maps = store.mappings(g.id),
    rules = store.notificationRules(g.id);
  if (sub === "status")
    return [
      "Verification " +
        (cfg.panel_channel ? "<#" + cfg.panel_channel + ">" : "unset"),
      "Matchmaking " + (cfg.lf_channel ? "<#" + cfg.lf_channel + ">" : "unset"),
      ...rules.map(
        (r) => "LF " + r.metric + " " + r.minimum + "+ → <@&" + r.role + ">",
      ),
      ...maps
        .filter((m) => m.active)
        .map((m) => m.slot + " → <@&" + m.role + ">"),
    ]
      .join("\n")
      .slice(0, 3950);
  if (sub === "notifications") {
    const metric = opts.getString("metric", true),
      minimum = opts.getNumber("minimum", true),
      role = opts.getRole("role");
    if (
      !Number.isFinite(minimum) ||
      minimum < 0 ||
      (metric === "stars"
        ? !Number.isInteger(minimum) || minimum > 100000
        : metric !== "fkdr" || minimum > 1000000)
    )
      throw new UserError("Choose a valid star or lifetime FKDR minimum.");
    if (!role) {
      store.db
        .prepare(
          "DELETE FROM lf_notifications WHERE guild=? AND metric=? AND minimum=?",
        )
        .run(g.id, metric, minimum);
      return (
        "Removed the LF notification mapping for " +
        metric +
        " " +
        minimum +
        "+."
      );
    }
    if (
      role.id === g.id ||
      role.managed ||
      !role.mentionable ||
      role.id === cfg.notify_role ||
      maps.some((m) => m.role === role.id) ||
      rules.some(
        (r) =>
          r.role === role.id && (r.metric !== metric || r.minimum !== minimum),
      )
    )
      throw new UserError(
        "Select a distinct, mentionable opt-in matchmaking role for this minimum.",
      );
    store.db
      .prepare(
        "INSERT INTO lf_notifications VALUES (?,?,?,?) ON CONFLICT(guild,metric,minimum) DO UPDATE SET role=excluded.role",
      )
      .run(g.id, metric, minimum, role.id);
    return (
      "Mapped " + metric + " " + minimum + "+ LF posts to <@&" + role.id + ">."
    );
  }
  if (sub === "roles") {
    const slot = slotName(opts.getString("slot", true)),
      picked = opts.getRole("role");
    const previous = maps.find((m) => m.active && m.slot === slot);
    if (picked) {
      const r = safeRole(await g.roles.fetch(picked.id));
      if (
        r.id === cfg.notify_role ||
        rules.some((rule) => rule.role === r.id) ||
        maps.some((m) => m.role === r.id && m.slot !== slot)
      )
        throw new UserError(
          "This role already has a different purpose in Hula.",
        );
      if (slot === "tagged" || slot.startsWith("tag:")) {
        if (r.hoist !== (slot === "tagged"))
          await r.setHoist(slot === "tagged");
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
    checkSend(ch, true);
    if (ch.id === cfg.lf_channel)
      throw new UserError("Choose a separate verification channel.");
    let old;
    if (ch.id === cfg.panel_channel && cfg.panel_message) {
      try {
        old = await ch.messages.fetch(cfg.panel_message);
      } catch (e) {
        if (!(e instanceof DiscordAPIError && e.code === 10008)) throw e;
      }
    }
    const message = old ? await old.edit(panel) : await ch.send(panel);
    store.db
      .prepare(
        "UPDATE guilds SET panel_channel=?,panel_message=? WHERE guild=?",
      )
      .run(ch.id, message.id, g.id);
    return "Verification panel ready in <#" + ch.id + ">.";
  }
  const verified = maps.find((m) => m.active && m.slot === "verified");
  if (!verified) throw new UserError("Map the verified role first.");
  safeRole(await g.roles.fetch(verified.role));
  const notify = opts.getRole("notify");
  if (
    notify &&
    (notify.id === g.id ||
      notify.managed ||
      !notify.mentionable ||
      maps.some((m) => m.role === notify.id) ||
      rules.some((rule) => rule.role === notify.id))
  )
    throw new UserError("Select a separate, mentionable opt-in role.");
  const channelId = opts.getChannel("channel")?.id ?? cfg.lf_channel,
    me = await g.members.fetchMe();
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
    if (ch.id === cfg.panel_channel)
      throw new UserError("Choose a separate LF channel.");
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
  } else {
    ch = await g.channels.create({
      name: "looking-for-party",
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
  store.db
    .prepare("UPDATE guilds SET lf_channel=?,notify_role=? WHERE guild=?")
    .run(ch.id, notify?.id ?? null, g.id);
  return "Matchmaking ready in <#" + ch.id + ">.";
}
