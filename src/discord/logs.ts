import {
  ChannelType,
  PermissionFlagsBits as P,
  type Guild,
  type GuildBasedChannel,
} from "discord.js";
import { log, UserError } from "../common.js";
import type { Store } from "../database.js";
import { card } from "./design.js";
import { screen, icon } from "./ui.js";

export function privateLog(channel: GuildBasedChannel | undefined | null) {
  if (channel?.type !== ChannelType.GuildText)
    throw new UserError("Select a private administrator text channel.");
  const g = channel.guild,
    me = g.members.me,
    overrides = channel.permissionOverwrites.cache;
  if (
    !me ||
    !channel.permissionsFor(me).has([P.ViewChannel, P.SendMessages]) ||
    !overrides.get(g.id)?.deny.has(P.ViewChannel, false) ||
    overrides.some(
      (o) =>
        o.id !== me.id &&
        o.allow.has(P.ViewChannel, false) &&
        !g.roles.cache.get(o.id)?.permissions.has(P.Administrator),
    )
  )
    throw new UserError(
      "Deny View Channel to @everyone. Allow only Hula and Administrator roles. Give Hula View Channel and Send Messages.",
    );
  return channel;
}
export function eventCard(title: string, details: string, actor?: string) {
  return screen(
    card(
      "neutral",
      title,
      details.slice(0, 2500) +
        (actor ? "\n-# Administrator · <@" + actor + ">" : ""),
    ),
    { badge: icon("settings", "◇") },
  );
}
export async function audit(
  store: Store,
  g: Guild,
  title: string,
  details: string,
  actor?: string,
) {
  try {
    const id = store.guild(g.id).log_channel;
    if (!id) return;
    const ch = privateLog(g.channels.cache.get(id));
    await ch.send(eventCard(title, details, actor));
  } catch {
    log("private_log_unavailable", "warn");
  }
}
