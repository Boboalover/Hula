import {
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
import { Plans, differences, snapshot } from "./config-tools.js";
import { control, memberReport } from "./control.js";
import { audit } from "./logs.js";
import type { MemberPort } from "../modules/roles.js";
import type { SyncResult } from "../modules/accounts.js";
import { openListing, changeListing } from "./listings.js";
import { screen, icon, type Screen } from "./ui.js";
import {
  Sessions,
  personal,
  progress,
  disconnect,
  type Session,
} from "./account.js";
import type { Stage } from "../modules/accounts.js";
import { card, plain, syncCard } from "./design.js";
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
  const plans = new Plans(),
    locks = new Busy(),
    sessions = new Sessions(store);
  const ephemeral = MessageFlags.Ephemeral;
  return async (i: Interaction) => {
    if (!i.guildId || !allowed.has(i.guildId)) {
      if (i.isRepliable())
        await i
          .reply({
            ...screen(
              card(
                "error",
                "Community access required",
                "Use Hula in an authorized community server.",
              ),
            ),
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          })
          .catch(() => log("private_server_rejection_failed", "warn"));
      return;
    }
    if (
      !i.inCachedGuild() ||
      !(
        i.isChatInputCommand() ||
        i.isButton() ||
        i.isModalSubmit() ||
        i.isStringSelectMenu()
      )
    )
      return;
    const g = i.guild,
      uid = i.user.id;
    const authorize = () => {
      requireAdmin(i.memberPermissions);
      requireAdmin(i.member.permissions);
    };
    const send = async (result: Screen | APIEmbed | string, title = "Hula") => {
      const payload =
        typeof result === "string"
          ? screen(card("success", title, result), {
              badge: icon("success", "✓"),
            })
          : "allowedMentions" in result
            ? result
            : screen(result);
      await i.editReply(payload);
    };
    try {
      let session: Session | undefined;
      if (!i.isChatInputCommand() && i.customId.startsWith("private:"))
        session = sessions.take(i.customId, g.id, uid);
      if (
        !i.isChatInputCommand() &&
        (i.isStringSelectMenu() ||
          (i.isButton() && i.customId.startsWith("control:")))
      ) {
        authorize();
        await i.deferUpdate();
        const [, category, p] = i.customId.split(":");
        const v = await control(
          store,
          g,
          accounts,
          allowed,
          i.isStringSelectMenu() ? i.values[0] : category,
          Number(p ?? 0),
        );
        await i.editReply({ ...v, attachments: [] });
        return;
      }
      if (i.isButton()) {
        if (i.customId.startsWith("lf:")) {
          await openListing(store, i, sessions, other);
          return;
        }
        const cfg = store.guild(g.id);
        const publicAction = [
          "hula:verify",
          "hula:help",
          "hula:account",
        ].includes(i.customId);
        if (
          publicAction &&
          (i.message.id !== cfg.panel_message ||
            i.channelId !== cfg.panel_channel)
        )
          throw new UserError("Use the current verification panel.");
        if (i.customId === "hula:verify" || session?.action === "verify") {
          const input = new TextInputBuilder()
            .setCustomId("ign")
            .setStyle(TextInputStyle.Short)
            .setPlaceholder("Your Minecraft Java username")
            .setMinLength(1)
            .setMaxLength(16)
            .setRequired(true);
          await i.showModal(
            new ModalBuilder()
              .setCustomId(sessions.issue(g.id, uid)("ign"))
              .setTitle("Connect your Minecraft account")
              .addLabelComponents(
                new LabelBuilder()
                  .setLabel("Minecraft Java username")
                  .setTextInputComponent(input),
              ),
          );
          return;
        }
      }
      if (
        i.isButton() &&
        session &&
        [
          "cancel",
          "unlink",
          "admin-unlink",
          "lf-close",
          "admin-apply",
          "admin-cancel",
        ].includes(session.action)
      )
        await i.deferUpdate();
      else await i.deferReply({ flags: ephemeral });
      const update = async (stage: Stage) => {
        try {
          await send(progress(stage));
        } catch {
          log("progress_unavailable", "warn");
        }
      };
      if (!i.isChatInputCommand() && i.isStringSelectMenu())
        throw new UserError("Reopen /setup status.");
      const cmd = i.isChatInputCommand() ? i.commandName : "";
      if (
        cmd === "admin" ||
        cmd === "setup" ||
        session?.action.startsWith("admin-")
      )
        authorize();
      if (
        i.isChatInputCommand() &&
        cmd === "admin" &&
        i.options.getSubcommand() === "diagnose"
      ) {
        const target = i.options.getUser("member");
        await send(
          target
            ? memberReport(
                store,
                await g.members.fetch({ user: target.id, force: true }),
              )
            : await control(store, g, accounts, allowed, "Diagnostics"),
        );
        return;
      }
      if (i.isChatInputCommand() && cmd === "setup") {
        const sub = i.options.getSubcommand();
        if (
          ["export", "import", "prestiges", "fkdr", "reputation"].includes(sub)
        ) {
          const preview = await locks.run(g.id + ":setup", () =>
            plans.preview(store, i, sessions),
          );
          await i.editReply(preview);
          return;
        }
        if (
          sub === "validate" ||
          (sub === "status" && !i.options.getInteger("page"))
        ) {
          await send(
            await control(
              store,
              g,
              accounts,
              allowed,
              sub === "validate" ? "Diagnostics" : "Overview",
            ),
          );
          return;
        }
        const before = snapshot(store, g.id);
        await send(
          await locks.run(g.id + ":setup", () => setup(i, store)),
          "Server setup updated",
        );
        if (sub !== "status")
          void audit(
            store,
            g,
            "Configuration changed",
            "/setup " +
              sub +
              "\n" +
              differences(before, snapshot(store, g.id)).join("\n"),
            uid,
          );
        return;
      }
      if (i.isButton() && session?.action === "admin-apply") {
        const diff = await locks.run(g.id + ":setup", async () =>
          plans.apply(store, g, i.customId),
        );
        void audit(store, g, "Configuration applied", diff.join("\n"), uid);
        await i.editReply({
          ...screen(
            card(
              "success",
              "Configuration saved",
              diff.length +
                " changes applied. Check /setup validate and republish the panel if its channel changed.",
            ),
          ),
          attachments: [],
        });
        return;
      }
      if (
        i.isButton() &&
        (session?.action === "cancel" || session?.action === "admin-cancel")
      ) {
        await send("No changes were made.", "Cancelled");
        return;
      }
      if (
        (i.isButton() || i.isModalSubmit()) &&
        session &&
        ["lf-edit", "lf-close"].includes(session.action)
      ) {
        const item = await changeListing(store, i, session, locks, other);
        if (item.author !== uid)
          void audit(
            store,
            g,
            session.action === "lf-close" ? "Listing closed" : "Listing edited",
            "<@" + item.author + "> · " + item.message,
            uid,
          );
        await send(
          "Your posting cooldown is unchanged.",
          session.action === "lf-edit" ? "Listing updated" : "Listing closed",
        );
        return;
      }
      if (
        i.isButton() &&
        !session &&
        !["hula:help", "hula:account"].includes(i.customId)
      )
        throw new UserError("This control expired. Reopen /help.");
      if (i.isModalSubmit() && session?.action !== "ign")
        throw new UserError("Reopen the current Verify panel.");
      const admin = cmd === "admin" || session?.action === "admin-unlink";
      const action = i.isChatInputCommand()
        ? admin
          ? i.options.getSubcommand()
          : cmd
        : (session?.action ?? i.customId.replace(/^hula:/, ""));
      const id =
        i.isChatInputCommand() && admin
          ? i.options.getUser("member", true).id
          : (session?.target ?? uid);
      const sync = async (
        kind: "verify" | "manual" | "refresh",
        fn: (m: MemberPort) => Promise<SyncResult>,
      ) => {
        const m = await member(g, id),
          before = new Set(m.roleIds),
          actor = admin ? uid : undefined;
        try {
          const r = await fn(m);
          const delta = store
            .mappings(g.id)
            .filter((x) => before.has(x.role) !== m.roleIds.has(x.role))
            .map(
              (x) =>
                x.slot +
                (before.has(x.role) ? " − " : " + ") +
                "<@&" +
                x.role +
                ">",
            );
          const incomplete =
            r.nickname === "failed" ||
            ["incomplete", "unavailable"].includes(r.reputation);
          if (kind !== "refresh" || delta.length || incomplete)
            void audit(
              store,
              g,
              {
                verify: "Automatic verification",
                manual: "Administrator verification",
                refresh: "Role synchronization",
              }[kind],
              [
                "<@" + id + ">",
                ...delta,
                "Nickname · " + r.nickname + " / Urchin · " + r.reputation,
              ].join("\n"),
              actor,
            );
          return syncCard(r, kind);
        } catch (e) {
          if (
            store.db
              .prepare(
                "SELECT failed FROM sync_status WHERE guild=? AND user=?",
              )
              .get(g.id, id)?.failed
          )
            void audit(
              store,
              g,
              "Role synchronization incomplete",
              "<@" + id + "> · Review /admin diagnose",
              actor,
            );
          throw e;
        }
      };
      let responseTitle = "Hula";
      const result = await locks.run<Screen | APIEmbed | string>(
        g.id + ":" + id,
        async () => {
          if (session) sessions.assertCurrent(session);
          if (action === "account" || action === "help")
            return personal(
              store,
              sessions,
              i.member,
              action === "help",
              accounts.reputationEnabled,
            );
          if (
            i.isButton() &&
            session &&
            ["enable", "disable"].includes(action)
          ) {
            const role = store.guild(g.id).notify_role;
            if (
              !role ||
              session.role !== role ||
              store.account(g.id, uid)?.state !== "active"
            )
              throw new UserError("Verify first and reopen /help.");
            const m = await member(g, uid);
            m.check([role], false);
            const on = action === "enable";
            if (m.roleIds.has(role) === on)
              throw new UserError("Your preferences changed. Reopen /help.");
            if (on) {
              store.db
                .prepare(
                  "INSERT OR IGNORE INTO notification_preferences VALUES (?,?,?)",
                )
                .run(g.id, uid, role);
              await m.add(role);
            } else {
              await m.remove(role);
              store.db
                .prepare(
                  "DELETE FROM notification_preferences WHERE guild=? AND user=? AND role=?",
                )
                .run(g.id, uid, role);
            }
            responseTitle = on
              ? "Notifications enabled"
              : "Notifications disabled";
            return on
              ? "You'll receive alerts for all BedWars LF posts."
              : "BedWars LF alerts are off.";
          }
          if (i.isModalSubmit()) {
            store.checkCooldown(g.id, uid, "verify");
            store.until(g.id, uid, "verify", Date.now() + 10000);
            const ign = i.fields.getTextInputValue("ign");
            return sync("verify", (m) =>
              accounts.verify(m, ign, undefined, update),
            );
          }
          if ((action === "unlink" && !session) || action === "disconnect")
            return disconnect(store, sessions, g.id, uid, id, admin);
          if (
            i.isButton() &&
            session &&
            (action === "unlink" || action === "admin-unlink")
          ) {
            responseTitle = "Account disconnected";
            try {
              await accounts.unlink(await member(g, id));
            } catch (e) {
              if (!admin || !(e instanceof DiscordAPIError && e.code === 10007))
                throw e;
              if (!store.account(g.id, id))
                throw new UserError("No account linked.");
              accounts.erase(g.id, id);
            }
            void audit(
              store,
              g,
              "Account disconnected",
              "<@" + id + ">",
              admin ? uid : undefined,
            );
            return "Association and associated profile data removed.";
          }

          if (action === "refresh")
            return sync("refresh", (m) => accounts.refresh(m, admin));
          if (!i.isChatInputCommand())
            throw new UserError("Reopen the current panel or /help.");
          if (admin && action === "verify") {
            requireAdmin(i.member.permissions);
            const reason = i.options.getString("reason")?.trim() || undefined;
            const ign = i.options.getString("ign", true);
            return sync("manual", (m) =>
              accounts.verify(m, ign, { administrator: uid, reason }, update),
            );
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
              i.member.displayAvatarURL({ size: 128 }),
            );
            return (
              "Posted in <#" + ch.id + ">. Teammates can contact you directly."
            );
          }
          throw new UserError("Unknown command. Use /help.");
        },
      );
      await send(result, responseTitle);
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

      const cool = e instanceof CooldownError;
      const payload = screen(
        card(
          cool ? "cooldown" : "error",
          cool
            ? "Not quite yet"
            : e instanceof HttpError
              ? e.provider + " lookup unavailable"
              : code === "50013"
                ? "Permission required"
                : "Couldn't complete that",
          description,
        ),
        { badge: cool ? icon("clock", "◷") : icon("failure", "×") },
      );
      try {
        if (i.deferred || i.replied) await i.editReply(payload);
        else
          await i.reply({
            ...payload,
            flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
          });
      } catch {
        log("interaction_reply_unavailable", "warn");
      }
    }
  };
}
