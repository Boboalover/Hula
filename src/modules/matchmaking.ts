import { DiscordAPIError, escapeMarkdown } from "discord.js";
import { z } from "zod";
import { Store, type NotificationRule } from "../database.js";
import { UserError, cooldownMs } from "../common.js";
export const modes = ["Doubles", "3s", "4s", "4v4", "Other"] as const;
export const lfInput = z.object({
  mode: z.enum(modes),
  stars: z.number().int().min(0).max(100000).optional(),
  fkdr: z.number().min(0).max(1000000).optional(),
  message: z.string().trim().min(1).max(300).optional(),
});
export type LFInput = z.infer<typeof lfInput>;
export const purple = 0x8062d6;
export function lfPost(
  user: string,
  ign: string,
  input: LFInput,
  notify: string | null,
  rules: readonly NotificationRule[] = [],
) {
  const requirements = [
    input.stars === undefined ? "" : input.stars + "+ ✫",
    input.fkdr === undefined ? "" : input.fkdr + "+ FKDR",
  ].filter(Boolean);
  const fields = [
    { name: "Player", value: escapeMarkdown(ign) + " · <@" + user + ">" },
    { name: "Mode", value: input.mode },
  ];
  if (requirements.length)
    fields.push({ name: "Requirements", value: requirements.join(" | ") });
  if (input.message)
    fields.push({
      name: "Message",
      value: escapeMarkdown(
        input.message.replaceAll("@", "@\u200b").replaceAll("<", "‹"),
      ),
    });
  let role = notify;
  if (requirements.length) {
    role =
      requirements.length === 1
        ? (rules.find((rule) => input[rule.metric] === rule.minimum)?.role ??
          null)
        : null;
  }
  return {
    content: role ? "<@&" + role + ">" : undefined,
    allowedMentions: { parse: [] as never[], roles: role ? [role] : [] },
    embeds: [{ color: purple, title: "Looking for Party", fields }],
  };
}
export async function publish(
  store: Store,
  g: string,
  u: string,
  data: unknown,
  other: boolean,
  canMention: (role: string) => boolean,
  send: (post: ReturnType<typeof lfPost>) => Promise<unknown>,
) {
  const a = store.account(g, u);
  if (a?.state !== "active")
    throw new UserError("Verify your account before posting.");
  const parsed = lfInput.safeParse(data);
  if (!parsed.success || (!other && parsed.data.mode === "Other"))
    throw new UserError("Check the mode, requirements and message length.");
  const notify = store.guild(g).notify_role;
  const usable = (id: string) => id !== g && canMention(id);
  const post = lfPost(
    u,
    a.ign,
    parsed.data,
    notify && usable(notify) ? notify : null,
    store.notificationRules(g).filter((rule) => usable(rule.role)),
  );
  store.transaction(() => {
    store.checkCooldown(g, u, "lf");
    store.until(g, u, "lf", Date.now() + cooldownMs);
  });
  try {
    await send(post);
  } catch (e) {
    // A definite Discord rejection cannot have published a message. An unknown delivery outcome keeps its reservation.
    if (e instanceof DiscordAPIError && e.status >= 400 && e.status < 500)
      store.db
        .prepare(
          "DELETE FROM cooldowns WHERE guild=? AND user=? AND command='lf'",
        )
        .run(g, u);
    throw e;
  }
  store.until(g, u, "lf", Date.now() + cooldownMs);
}
