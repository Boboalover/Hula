import { card, plain } from "../discord/design.js";
import { button, icon, row, screen, type Screen } from "../discord/ui.js";
import { ButtonStyle, DiscordAPIError } from "discord.js";
import { z } from "zod";
import { Store } from "../database.js";
import { UserError, cooldownMs } from "../common.js";
export const modes = ["Doubles", "3s", "4s", "4v4", "Other"] as const;
export const lfInput = z.object({
  mode: z.enum(modes),
  stars: z.number().int().min(0).max(100000).optional(),
  fkdr: z.number().min(0).max(1000000).optional(),
  message: z.string().trim().min(1).max(300).optional(),
});
export type LFInput = z.infer<typeof lfInput>;

export function lfPost(
  user: string,
  ign: string,
  input: LFInput,
  role: string | null,
  avatar?: string,
  revision = 0,
) {
  const requirements = [
    input.stars === undefined ? "" : input.stars + "+ ✫",
    input.fkdr === undefined ? "" : input.fkdr + "+ FKDR",
  ].filter(Boolean);
  const fields = [{ name: "Mode", value: input.mode as string }];
  if (requirements.length)
    fields.push({ name: "Requirements", value: requirements.join("  ·  ") });
  if (input.message)
    fields.push({ name: "Message", value: plain(input.message) });
  return screen(
    card(
      "brand",
      "Looking for teammates",
      "\u0060" + ign + "\u0060  ·  <@" + user + ">",
      fields,
      "Contact the author directly to play.",
    ),
    {
      avatar,
      ping: role ?? undefined,
      badge: icon("bedwars", "✦"),
      actions: [
        row(
          button(
            "lf:edit:" + revision,
            "Edit Listing",
            ButtonStyle.Secondary,
            "edit",
          ),
          button(
            "lf:close:" + revision,
            "Close Listing",
            ButtonStyle.Secondary,
            "close",
          ),
        ),
      ],
    },
  );
}
export function closedPost() {
  return screen(
    card(
      "closed",
      "Party found",
      "This player is no longer looking for teammates.",
    ),
    { badge: icon("found", "✓") },
  );
}
export async function publish(
  store: Store,
  g: string,
  u: string,
  data: unknown,
  other: boolean,
  canMention: (role: string) => boolean,
  send: (post: Screen) => Promise<{ id: string; channelId: string }>,
  avatar?: string,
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
    avatar,
  );
  store.transaction(() => {
    store.checkCooldown(g, u, "lf");
    store.until(g, u, "lf", Date.now() + cooldownMs);
  });
  try {
    const message = await send(post);
    store.db
      .prepare(
        "INSERT INTO listings(message,guild,channel,author,ign,avatar,input) VALUES (?,?,?,?,?,?,?)",
      )
      .run(
        message.id,
        g,
        message.channelId,
        u,
        a.ign,
        avatar ?? null,
        JSON.stringify(parsed.data),
      );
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
