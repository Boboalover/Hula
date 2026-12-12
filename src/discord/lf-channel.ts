import {
  ChannelType,
  DiscordAPIError,
  PermissionFlagsBits,
  type Message,
} from "discord.js";
import { log } from "../common.js";
import type { Store } from "../database.js";

const warningMs = 5000;

function deletionFailed(error: unknown, event: string) {
  if (error instanceof DiscordAPIError && error.code === 10008) return;
  log(event, "warn");
}

export function enforceMatchmaking(store: Store, allowed: ReadonlySet<string>) {
  const warned = new Set<string>();
  const configured = store.db.prepare(
    "SELECT 1 FROM guilds WHERE guild=? AND lf_channel=?",
  );
  return async (message: Message) => {
    if (
      !message.guildId ||
      !allowed.has(message.guildId) ||
      message.author.bot ||
      message.webhookId ||
      message.system ||
      message.channel.type !== ChannelType.GuildText
    )
      return;
    const channel = message.channel;
    try {
      if (!configured.get(message.guildId, channel.id)) return;
      const me = channel.guild.members.me;
      if (
        !me ||
        !channel.permissionsFor(me).has(PermissionFlagsBits.ManageMessages)
      ) {
        log("lf_manage_messages_missing", "warn");
        return;
      }
      await message.delete();
    } catch (error) {
      deletionFailed(error, "lf_message_delete_failed");
      return;
    }

    const key = message.guildId + ":" + message.author.id;
    if (warned.has(key)) return;
    warned.add(key);
    try {
      const warning = await channel.send({
        content:
          "<@" +
          message.author.id +
          "> Please use the `/lf` command instead of sending regular messages in this channel.",
        allowedMentions: { parse: [], users: [message.author.id], roles: [] },
      });
      setTimeout(() => {
        warned.delete(key);
        void warning
          .delete()
          .catch((error) => deletionFailed(error, "lf_warning_delete_failed"));
      }, warningMs).unref();
    } catch {
      warned.delete(key);
      log("lf_warning_send_failed", "warn");
    }
  };
}
