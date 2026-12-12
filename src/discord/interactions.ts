import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  DiscordAPIError,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type Interaction,
  type Guild,
} from "discord.js";
import { Busy, UserError, log } from "../common.js";
import type { Store } from "../database.js";
import type { Accounts } from "../modules/accounts.js";
import { publish, purple } from "../modules/matchmaking.js";
import { checkSend, setup } from "./setup.js";
import { memberPort, requireAdmin } from "./member.js";
async function member(g: Guild, id: string) {
  return memberPort(await g.members.fetch({ user: id, force: true }));
}
export function interactions(
  store: Store,
  accounts: Accounts,
  other: boolean,
  allowed: ReadonlySet<string>,
) {
  const locks = new Busy();
  return async (i: Interaction) => {
    if (!i.guildId || !allowed.has(i.guildId)) {
      if (i.isRepliable()) {
        await i
          .reply({
            content: "Hula is available only in its private community servers.",
            flags: MessageFlags.Ephemeral,
            allowedMentions: { parse: [] },
          })
          .catch(() => log("private_server_rejection_failed", "warn"));
      }
      return;
    }
    if (
      !i.inCachedGuild() ||
      !(i.isChatInputCommand() || i.isButton() || i.isModalSubmit())
    )
      return;
    try {
      const g = i.guild,
        uid = i.user.id;
      if (i.isButton()) {
        if (i.customId.startsWith("hula:notify:")) {
          await i.deferReply({ flags: MessageFlags.Ephemeral });
          const info = await locks.run(g.id + ":" + uid, async () => {
            const role = store.guild(g.id).notify_role;
            if (!role || i.customId !== "hula:notify:" + role)
              throw new UserError(
                "Reopen /help for the current notification role.",
              );
            if (store.account(g.id, uid)?.state !== "active")
              throw new UserError("Verify before changing LF notifications.");
            const m = await member(g, uid);
            m.check([role], false);
            if (m.roleIds.has(role)) {
              await m.remove(role);
              store.db
                .prepare(
                  "DELETE FROM notification_preferences WHERE guild=? AND user=? AND role=?",
                )
                .run(g.id, uid, role);
              return "LF notifications disabled.";
            }
            store.db
              .prepare(
                "INSERT OR IGNORE INTO notification_preferences VALUES (?,?,?)",
              )
              .run(g.id, uid, role);
            await m.add(role);
            return "LF notifications enabled for all LF posts.";
          });
          await i.editReply({ content: info });
          return;
        }
        if (i.customId !== "hula:verify") return;
        const cfg = store.guild(g.id);
        if (
          i.message.id !== cfg.panel_message ||
          i.channelId !== cfg.panel_channel
        )
          throw new UserError(
            "Use the current verification panel. Ask a moderator for its location.",
          );
        const input = new TextInputBuilder()
          .setCustomId("ign")
          .setStyle(TextInputStyle.Short)
          .setMinLength(1)
          .setMaxLength(16)
          .setRequired(true);
        await i.showModal(
          new ModalBuilder()
            .setCustomId("hula:ign")
            .setTitle("Verify Minecraft account")
            .addLabelComponents(
              new LabelBuilder()
                .setLabel("Minecraft Java username")
                .setTextInputComponent(input),
            ),
        );
        return;
      }
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      let result: string;
      if (i.isModalSubmit()) {
        if (
          i.customId !== "hula:ign" ||
          i.channelId !== store.guild(g.id).panel_channel
        )
          throw new UserError("Reopen the current Verify panel.");
        result = await locks.run(g.id + ":" + uid, async () => {
          store.checkCooldown(g.id, uid, "verify");
          store.until(g.id, uid, "verify", Date.now() + 10_000);
          return accounts.verify(
            await member(g, uid),
            i.fields.getTextInputValue("ign"),
          );
        });
      } else if (i.commandName === "setup") {
        requireAdmin(i.memberPermissions);
        result = await locks.run(g.id + ":setup", () => setup(i, store));
      } else if (i.commandName === "help") {
        result =
          "Use the Verify button after linking your Discord username on Hypixel. Use /lf in the matchmaking channel and contact the author directly. /lf and /refresh each have a 30-minute cooldown. /unlink removes your association. Contact server staff about ownership disputes or Urchin appeals.";
      } else {
        const admin = i.commandName === "admin";
        if (admin) requireAdmin(i.memberPermissions);
        const id = admin ? i.options.getUser("member", true).id : uid;
        const action = admin ? i.options.getSubcommand() : i.commandName;
        result = await locks.run(g.id + ":" + id, async () => {
          if (action === "status") {
            const a = store.account(g.id, id);
            if (!a) return "No account linked.";
            const rep = store.db
              .prepare(
                "SELECT tags,checked FROM reputation WHERE guild=? AND user=?",
              )
              .get(g.id, id);
            return (
              "Account " +
              a.ign +
              " · " +
              a.uuid +
              "\nState " +
              a.state +
              "\nLast successful Urchin lookup " +
              (rep
                ? "<t:" +
                  Math.floor(Number(rep.checked) / 1000) +
                  ":R> · " +
                  String(rep.tags)
                : "unavailable")
            );
          }
          if (action === "unlink") {
            try {
              await accounts.unlink(await member(g, id));
            } catch (e) {
              if (!admin || !(e instanceof DiscordAPIError && e.code === 10007))
                throw e;
              accounts.erase(g.id, id);
            }
            return "Association and associated profile data removed.";
          }
          if (action === "refresh")
            return accounts.refresh(await member(g, id), admin);
          if (action === "lf") {
            const cfg = store.guild(g.id),
              ch = i.channel;
            if (
              !ch ||
              ch.type !== ChannelType.GuildText ||
              ch.id !== cfg.lf_channel
            )
              throw new UserError(
                "Run /lf in the configured matchmaking channel.",
              );
            const verified = store
              .mappings(g.id)
              .find((m) => m.active && m.slot === "verified");
            if (!verified || !i.member.roles.cache.has(verified.role))
              throw new UserError(
                "The Verified role is required. Verify or use /refresh.",
              );
            checkSend(ch);
            await publish(
              store,
              g.id,
              id,
              {
                mode: i.options.getString("mode", true),
                stars: i.options.getInteger("stars") ?? undefined,
                fkdr: i.options.getNumber("fkdr") ?? undefined,
                message: i.options.getString("message") ?? undefined,
              },
              other,
              (roleId) => {
                const role = g.roles.cache.get(roleId);
                return !!role && role.mentionable && !role.managed;
              },
              (post) => ch.send({ ...post, nonce: i.id, enforceNonce: true }),
            );
            return (
              "Posted in <#" + ch.id + ">. Teammates can contact you directly."
            );
          }
          throw new UserError("Unknown command. Use /help.");
        });
      }
      const notify =
        i.isChatInputCommand() && i.commandName === "help"
          ? store.guild(g.id).notify_role
          : null;
      const components = notify
        ? [
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              new ButtonBuilder()
                .setStyle(ButtonStyle.Secondary)
                .setCustomId("hula:notify:" + notify)
                .setLabel("Toggle notifications for all LF posts"),
            ),
          ]
        : [];
      await i.editReply({
        embeds: [{ color: purple, title: "Hula", description: result }],
        components,
        allowedMentions: { parse: [] },
      });
    } catch (e) {
      const code = e instanceof DiscordAPIError ? String(e.code) : "";
      log("interaction_failed", "warn", {
        kind: e instanceof UserError ? "user" : code || "internal",
      });
      const description =
        e instanceof UserError
          ? e.message
          : ["50001", "50013"].includes(code)
            ? "Discord denied access. Check Hula’s role hierarchy and channel permissions, then retry."
            : "The request could not be completed. Try again or ask a moderator.";
      const payload = {
        embeds: [
          {
            color: 0xb64858,
            title: "Could not complete the request",
            description,
          },
        ],
        allowedMentions: { parse: [] as never[] },
      };
      try {
        if (i.deferred || i.replied) await i.editReply(payload);
        else await i.reply({ ...payload, flags: MessageFlags.Ephemeral });
      } catch {
        log("interaction_reply_unavailable", "warn");
      }
    }
  };
}
