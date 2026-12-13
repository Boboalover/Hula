import {
  MessageFlags,
  ButtonStyle,
  ChannelType,
  DiscordAPIError,
  LabelBuilder,
  ModalBuilder,
  PermissionFlagsBits as P,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import { type Busy, UserError } from "../common.js";
import type { Store } from "../database.js";
import {
  closedPost,
  lfInput,
  lfPost,
  type LFInput,
} from "../modules/matchmaking.js";
import { button, row, screen, type Screen } from "./ui.js";
import type { Sessions, Session } from "./account.js";
import { card } from "./design.js";

type Listing = {
  author: string;
  channel: string;
  message: string;
  revision: number;
  input: string;
  ign: string;
  avatar: string | null;
  closed: number;
};
type Control = ButtonInteraction<"cached"> | ModalSubmitInteraction<"cached">;
export function listing(
  store: Store,
  i: Control,
  message: string,
  revision: number,
) {
  const item = store.db
    .prepare("SELECT * FROM listings WHERE guild=? AND message=? AND channel=?")
    .get(i.guildId, message, i.channelId) as unknown as Listing | undefined;
  if (!item || item.closed || item.revision !== revision)
    throw new UserError(
      "This listing has changed or closed. Use the latest card.",
    );
  if (
    item.author !== i.user.id &&
    !(
      i.memberPermissions.has(P.Administrator) &&
      i.member.permissions.has(P.Administrator)
    )
  )
    throw new UserError(
      "Only the author or an administrator can manage this listing.",
    );
  return item;
}
export function editModal(key: string, data: LFInput, other: boolean) {
  const modal = new ModalBuilder().setTitle("Edit listing").setCustomId(key);
  for (const [name, label, max] of [
    ["mode", "Mode · Doubles, 3s, 4s, 4v4" + (other ? ", Other" : ""), 7],
    ["stars", "Minimum stars", 6],
    ["fkdr", "Minimum lifetime FKDR", 20],
    ["message", "Message", 300],
  ] as const) {
    const input = new TextInputBuilder()
      .setCustomId(name)
      .setRequired(name === "mode")
      .setMaxLength(max)
      .setStyle(
        name === "message" ? TextInputStyle.Paragraph : TextInputStyle.Short,
      );
    if (data[name] !== undefined) input.setValue(String(data[name]));
    modal.addLabelComponents(
      new LabelBuilder().setLabel(label).setTextInputComponent(input),
    );
  }
  return modal;
}
export async function openListing(
  store: Store,
  i: ButtonInteraction<"cached">,
  sessions: Sessions,
  other: boolean,
) {
  const [, action, rev] = i.customId.split(":");
  const item = listing(store, i, i.message.id, Number(rev));
  const key = sessions.issue(i.guildId, i.user.id);
  const ref = item.message + ":" + rev;
  if (action === "edit")
    return i.showModal(
      editModal(
        key("lf-edit", ref),
        lfInput.parse(JSON.parse(item.input)),
        other,
      ),
    );
  return i.reply({
    ...screen(
      card(
        "security",
        "Close this listing?",
        "The card will show Party found. Your posting cooldown stays the same.",
      ),
      {
        actions: [
          row(
            button(key("lf-close", ref), "Close listing", ButtonStyle.Danger),
            button(key("cancel"), "Cancel"),
          ),
        ],
      },
    ),
    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
  });
}
function fromModal(i: ModalSubmitInteraction<"cached">, other: boolean) {
  const value = (k: string) => i.fields.getTextInputValue(k).trim();
  const num = (s: string) =>
    !s ? undefined : /^\d+(?:\.\d+)?$/.test(s) ? Number(s) : NaN;
  const parsed = lfInput.safeParse({
    mode: value("mode"),
    stars: num(value("stars")),
    fkdr: num(value("fkdr")),
    message: value("message") || undefined,
  });
  if (!parsed.success || (!other && parsed.data.mode === "Other"))
    throw new UserError(
      "Check the mode and numeric requirements. Leave optional fields blank to remove them.",
    );
  return parsed.data;
}
export async function changeListing(
  store: Store,
  i: Control,
  s: Session,
  locks: Busy,
  other: boolean,
) {
  const [id, rev] = s.role!.split(":");
  return locks.run("listing:" + id, async () => {
    const item = listing(store, i, id!, Number(rev));
    const ch = i.channel;
    if (ch?.type !== ChannelType.GuildText)
      throw new UserError("Listing channel unavailable.");
    const data = i.isModalSubmit() ? fromModal(i, other) : undefined;
    if ((s.action === "lf-edit") !== !!data)
      throw new UserError("Reopen the listing.");
    const payload: Screen = data
      ? lfPost(
          item.author,
          item.ign,
          data,
          null,
          item.avatar ?? undefined,
          item.revision + 1,
        )
      : closedPost();
    try {
      await ch.messages.edit(item.message, payload);
    } catch (e) {
      if (!(e instanceof DiscordAPIError && e.code === 10008)) throw e;
      store.db
        .prepare("DELETE FROM listings WHERE message=?")
        .run(item.message);
      throw new UserError("This listing was removed.");
    }
    store.db
      .prepare(
        "UPDATE listings SET revision=revision+1,closed=?,input=?,ign=?,avatar=? WHERE message=?",
      )
      .run(
        data ? 0 : 1,
        data ? JSON.stringify(data) : null,
        data ? item.ign : null,
        data ? item.avatar : null,
        item.message,
      );
    return item;
  });
}
