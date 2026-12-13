import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  FileBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type APIEmbed,
} from "discord.js";
import { fileURLToPath } from "node:url";
export const palette = {
  brand: 0x9175e8,
  secondary: 0xc4b5fd,
  success: 0x6ee7b7,
  error: 0xfb7185,
  security: 0xfcd34d,
  cooldown: 0xfcd34d,
  admin: 0x93c5fd,
  neutral: 0x94a3b8,
  closed: 0x64748b,
};
export const symbols = new Map<string, string>();
export function icon(name: string, fallback: string) {
  const id = symbols.get("hula_" + name);
  return id ? "<:hula_" + name + ":" + id + ">" : fallback;
}
export function button(
  id: string,
  label: string,
  style:
    | ButtonStyle.Primary
    | ButtonStyle.Secondary
    | ButtonStyle.Danger = ButtonStyle.Secondary,
  glyph?: string,
) {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  const emoji = glyph && symbols.get("hula_" + glyph);
  if (emoji) b.setEmoji({ id: emoji });
  return b;
}
export const row = (...buttons: ButtonBuilder[]) =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);
export function menu(id: string, categories: string[]) {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(id)
      .setPlaceholder("Choose a category")
      .addOptions(categories.map((label) => ({ label, value: label }))),
  );
}
export type Banner = "connect" | "account" | "welcome" | "control";
type Options = {
  download?: string;
  banner?: Banner;
  actions?: ReturnType<typeof row | typeof menu>[];
  avatar?: string;
  ping?: string;
  badge?: string;
};
const display = (s: string) => new TextDisplayBuilder().setContent(s);
export function screen(view: APIEmbed, opts: Options = {}, extra?: APIEmbed) {
  const files: { attachment: string; name: string }[] = [];
  const build = (v: APIEmbed, first: boolean) => {
    const box = new ContainerBuilder().setAccentColor(v.color ?? palette.brand);
    if (first && opts.banner) {
      const name = opts.banner + ".png";
      files.push({
        attachment: fileURLToPath(
          new URL("../../assets/banners/" + name, import.meta.url),
        ),
        name,
      });
      box.addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems(
          new MediaGalleryItemBuilder()
            .setURL("attachment://" + name)
            .setDescription(v.title ?? "Hula"),
        ),
      );
    }
    const badge = first ? opts.badge : icon("shield", "◆");
    const heading =
      "## " +
      (badge ? badge + "  " : "") +
      v.title +
      (v.description ? "\n" + v.description : "");
    const avatar = first && (opts.avatar ?? v.thumbnail?.url);
    if (avatar)
      box.addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(display(heading))
          .setThumbnailAccessory(new ThumbnailBuilder().setURL(avatar)),
      );
    else box.addTextDisplayComponents(display(heading));
    if (v.fields?.length) {
      box.addSeparatorComponents(new SeparatorBuilder());
      box.addTextDisplayComponents(
        display(
          v.fields.map((f) => "**" + f.name + "**\n" + f.value).join("\n\n"),
        ),
      );
    }
    if (v.footer?.text && v.footer.text !== "Hula")
      box.addTextDisplayComponents(display("-# " + v.footer.text));
    if (first && opts.download)
      box.addFileComponents(
        new FileBuilder().setURL("attachment://" + opts.download),
      );
    if (first && opts.actions)
      for (const a of opts.actions) box.addActionRowComponents(a.toJSON());
    return box.toJSON();
  };
  const components = [
    ...(opts.ping ? [display("<@&" + opts.ping + ">").toJSON()] : []),
    build(view, true),
    ...(extra ? [build(extra, false)] : []),
  ];
  const seen = new Set<string>();
  let count = 0,
    length = 0;
  JSON.stringify(components, (_, v) => {
    if (v && typeof v === "object" && "type" in v) {
      count++;
      if (v.type === 1 && (v.components.length < 1 || v.components.length > 5))
        throw new Error("Invalid action row");
      if (v.custom_id) {
        if (seen.has(v.custom_id) || v.custom_id.length > 100)
          throw new Error("Invalid component ID");
        seen.add(v.custom_id);
      }
      if (v.type === 10) length += v.content.length;
    }
    return v;
  });
  if (count > 40 || length > 4000) throw new Error("Component budget exceeded");
  return {
    flags: MessageFlags.IsComponentsV2 as const,
    components,
    files,
    allowedMentions: {
      parse: [] as never[],
      roles: opts.ping ? [opts.ping] : [],
    },
  };
}
export type Screen = ReturnType<typeof screen>;
