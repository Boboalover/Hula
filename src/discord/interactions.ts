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
  type APIEmbed,
  type Interaction,
  type Guild,
} from "discord.js";
import { card, help, plain, syncCard } from "./design.js";
import { Busy, CooldownError, UserError, log } from "../common.js";
import type { Store } from "../database.js";
import type { Accounts } from "../modules/accounts.js";
import { publish } from "../modules/matchmaking.js";
import { HttpError } from "../integrations/http.js";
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
            embeds: [
              card(
                "error",
                "Community access required",
                "Use Hula in an authorized community server.",
              ),
            ],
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
          await i.editReply({
            embeds: [card("success", "BedWars notifications", info)],
            allowedMentions: { parse: [] },
          });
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
          .setPlaceholder("Your Minecraft Java username")
          .setMinLength(1)
          .setMaxLength(16)
          .setRequired(true);
        await i.showModal(
          new ModalBuilder()
            .setCustomId("hula:ign")
            .setTitle("Connect your Minecraft account")
            .addLabelComponents(
              new LabelBuilder()
                .setLabel("Minecraft Java username")
                .setTextInputComponent(input),
            ),
        );
        return;
      }
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      let result: string | APIEmbed;
      let responseTitle = "Hula";
      let administrative = false;
      if (i.isModalSubmit()) {
        if (
          i.customId !== "hula:ign" ||
          i.channelId !== store.guild(g.id).panel_channel
        )
          throw new UserError("Reopen the current Verify panel.");
        result = await locks.run(g.id + ":" + uid, async () => {
          store.checkCooldown(g.id, uid, "verify");
          store.until(g.id, uid, "verify", Date.now() + 10_000);
          return syncCard(
            await accounts.verify(
              await member(g, uid),
              i.fields.getTextInputValue("ign"),
            ),
            "verify",
          );
        });
      } else if (i.commandName === "setup") {
        requireAdmin(i.memberPermissions);
        administrative = true;
        responseTitle = "Server setup updated";
        result = await locks.run(g.id + ":setup", () => setup(i, store));
      } else if (i.commandName === "help") {
        result = help();
      } else {
        const admin = i.commandName === "admin";
        if (admin) requireAdmin(i.memberPermissions);
        administrative = admin;
        const id = admin ? i.options.getUser("member", true).id : uid;
        const action = admin ? i.options.getSubcommand() : i.commandName;
        result = await locks.run(g.id + ":" + id, async () => {
          if (admin && action === "verify") {
            requireAdmin(i.member.permissions);
            const reason = i.options.getString("reason")?.trim() || undefined;
            const report = await accounts.verify(
              await member(g, id),
              i.options.getString("ign", true),
              { administrator: uid, reason },
            );
            return syncCard(report, "manual");
          }
          if (action === "status") {
            responseTitle = "Account review";
            const a = store.account(g.id, id);
            if (!a) return "No account linked.";
            const rep = store.db
              .prepare(
                "SELECT tags,checked FROM reputation WHERE guild=? AND user=?",
              )
              .get(g.id, id);
            return card(
              "admin",
              "Account review",
              "<@" + id + "> · " + plain(a.ign),
              [
                { name: "Minecraft UUID", value: a.uuid },
                { name: "Synchronization", value: a.state },
                {
                  name: "Verification method",
                  value: {
                    legacy: "Legacy · method unknown",
                    automatic: "Hypixel social link",
                    manual: "Administrator assisted",
                  }[a.method],
                },
                ...(a.approved_by
                  ? [{ name: "Approved by", value: "<@" + a.approved_by + ">" }]
                  : []),
                ...(a.verified_at
                  ? [
                      {
                        name: "Association recorded",
                        value: "<t:" + Math.floor(a.verified_at / 1000) + ":f>",
                      },
                    ]
                  : []),
                ...(a.reason
                  ? [{ name: "Administrative note", value: plain(a.reason) }]
                  : []),
                {
                  name: "Last successful Urchin lookup",
                  value: rep
                    ? "<t:" +
                      Math.floor(Number(rep.checked) / 1000) +
                      ":R> · " +
                      plain(String(rep.tags))
                    : "Unavailable",
                },
              ],
            );
          }
          if (action === "unlink") {
            responseTitle = "Account unlinked";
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
            return syncCard(
              await accounts.refresh(await member(g, id), admin),
              "refresh",
            );
          if (action === "lf") {
            responseTitle = "LF post published";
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
        embeds: [
          typeof result === "string"
            ? card(administrative ? "admin" : "success", responseTitle, result)
            : result,
        ],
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
          card(
            e instanceof CooldownError ? "cooldown" : "error",
            e instanceof CooldownError
              ? "Cooldown active"
              : e instanceof HttpError
                ? e.provider + " lookup unavailable"
                : code === "50013"
                  ? "Permission required"
                  : "Request incomplete",
            description,
          ),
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
