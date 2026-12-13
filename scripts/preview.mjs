// Offline reference renderer. No token, local configuration or external requests.
import { mkdirSync, writeFileSync } from "node:fs";
import { Store } from "../dist/database.js";
import {
  panel,
  personal,
  progress,
  Sessions,
} from "../dist/discord/account.js";
import { screen, icon } from "../dist/discord/ui.js";
import { syncCard, card } from "../dist/discord/design.js";
import { control } from "../dist/discord/control.js";
import { eventCard } from "../dist/discord/logs.js";
import { reference } from "../dist/discord/catalog.js";
import { lfPost, closedPost } from "../dist/modules/matchmaking.js";
import { ChannelType } from "discord.js";

const db = new Store(":memory:"),
  sessions = new Sessions(db),
  guild = "community";
db.guild(guild);
db.db.exec(
  "UPDATE guilds SET notify_role='alerts',panel_channel='verify',panel_message='panel',lf_channel='lf',log_channel=NULL",
);
const slots = [
  "verified",
  "unverified",
  ...Object.keys(reference.prestiges).slice(0, 36),
  ...Object.keys(reference.fkdr),
  ...Object.keys(reference.reputation),
];
for (const s of slots)
  db.db.prepare("INSERT INTO mappings VALUES(?,?,?,1)").run(guild, s, s);
const roles = new Map(
  slots.map((id) => [
    id,
    { id, editable: true, permissions: { bitfield: 0n }, guild: { id: guild } },
  ]),
);
roles.set("alerts", {
  ...roles.get("verified"),
  id: "alerts",
  mentionable: true,
});
const channel = {
  type: ChannelType.GuildText,
  permissionsFor: () => ({ has: () => true }),
  messages: {
    fetch: async () => ({
      author: { id: "bot" },
      components: [{ custom_id: "hula:account" }],
    }),
  },
};
const g = {
  id: guild,
  client: { isReady: () => true },
  members: { me: { id: "bot", permissions: { has: () => true } } },
  roles: { cache: roles },
  channels: {
    cache: new Map([
      ["verify", channel],
      ["lf", channel],
    ]),
  },
};
const accounts = {
  health: {
    hypixel: true,
    urchin: true,
    rates: ["Hypixel", "Minecraft", "Urchin"].map((name) => ({
      name,
      used: 1,
      limit: 300,
    })),
  },
  reputationEnabled: true,
};
const avatar = "https://cdn.discordapp.com/embed/avatars/1.png",
  user = "fern",
  ign = "BridgeFern";
const member = {
  guild: g,
  id: user,
  displayAvatarURL: () => avatar,
  roles: {
    cache: new Map([
      ["stars:200", { colors: { primaryColor: 0xf9c664 } }],
      ["fkdr:5", {}],
      ["verified", {}],
      ["alerts", {}],
    ]),
  },
};
const disconnected = personal(db, sessions, member, false, true);
db.link(guild, user, "synthetic", ign);
db.db.exec(
  "UPDATE accounts SET state='active';INSERT INTO sync_status(guild,user,synced,reputation) VALUES('community','fern',1000000,'updated')",
);
const report = {
  ign,
  member: user,
  avatar,
  stars: "stars:200",
  fkdr: "fkdr:5",
  verified: "verified",
  reputation: "updated",
  nickname: "updated",
  matchmaking: true,
};
const views = [
  ["Verification", panel()],
  ["Security", { components: panel().components.slice(1) }],
  ["Progress", progress("confirmed")],
  ["Verified", screen(syncCard(report, "verify"))],
  ["Manual", screen(syncCard({ ...report, nickname: "restricted" }, "manual"))],
  ["Account", personal(db, sessions, member, false, true)],
  ["Disconnected", disconnected],
  [
    "Matchmaking",
    lfPost(
      user,
      ign,
      {
        mode: "4s",
        stars: 200,
        fkdr: 5,
        message: "Grinding wins, voice chat preferred.",
      },
      "alerts",
      avatar,
    ),
  ],
  ["Quick listing", lfPost(user, ign, { mode: "Doubles" }, null, avatar)],
  ["Closed", closedPost()],
  ["Help", personal(db, sessions, member, true, true)],
  ["Control center", await control(db, g, accounts, new Set([guild]))],
  [
    "Diagnostics",
    await control(db, g, accounts, new Set([guild]), "Diagnostics"),
  ],
  [
    "Private log",
    eventCard(
      "Administrator verification",
      "<@fern>\nverified + <@&verified>\nstars:200 + <@&stars:200>",
      "staff",
    ),
  ],
  [
    "Cooldown",
    screen(card("cooldown", "Not quite yet", "Try again <t:1300:R>."), {
      badge: icon("clock", "◷"),
    }),
  ],
  [
    "Error",
    screen(
      card(
        "error",
        "Couldn't complete that",
        "Add your Discord username in Hypixel social settings, then try Verify again.",
      ),
      { badge: icon("failure", "×") },
    ),
  ],
];
db.db.close();
const labels = {
  fern: "@Fern",
  staff: "@Rowan",
  "&verified": "@Verified",
  "&stars:200": "@Gold",
  "&fkdr:5": "@5–7 FKDR",
  "&alerts": "@BedWars",
  verify: "#verify",
  lf: "#looking-for-party",
};
function rich(s) {
  return s
    .replace(/<t:(\d+):R>/g, (_, n) =>
      n === "1000" ? "2 minutes ago" : "in 14 minutes",
    )
    .replace(/<[@#]([^>]+)>/g, (_, id) => "‹" + labels[id] + "›")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replace(/‹([^›]+)›/g, "<mark>$1</mark>")
    .replace(/^## (.+)$/gm, "<b>$1</b>")
    .replace(/^-# (.+)$/gm, "<small>$1</small>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\x60([^\x60]+)\x60/g, "<code>$1</code>")
    .replaceAll("\n", "<br>");
}
function render(c) {
  const kids = () => c.components.map(render).join("");
  switch (c.type) {
    case 17:
      return (
        '<section style="border-left-color:#' +
        c.accent_color.toString(16).padStart(6, "0") +
        '">' +
        kids() +
        "</section>"
      );
    case 12:
      return (
        '<img alt="Hula" src="../../assets/banners/' +
        c.items[0].media.url.split("//")[1] +
        '">'
      );
    case 10:
      return "<div>" + rich(c.content) + "</div>";
    case 14:
      return "<hr>";
    case 9:
      return "<aside><i>F</i>" + kids() + "</aside>";
    case 1:
      return "<nav>" + kids() + "</nav>";
    case 2:
      return '<span class="style' + c.style + '">' + c.label + "</span>";
    case 3:
      return '<span class="select">' + c.placeholder + "　⌄</span>";
    default:
      throw new Error("Unrecognized component");
  }
}
const css =
  '*{box-sizing:border-box}body{margin:0;background:#17171b;color:#e3e3e9;font:15px/1.38 "Segoe UI",sans-serif}main{max-width:1070px;margin:auto;padding:20px}header{color:#c4b5fd;padding:24px 12px}h1{margin:0}article{padding:24px;background:#232329;border-radius:18px;margin:12px auto}h2{font-size:13px;font-weight:600;letter-spacing:1.6px;color:#c4b5fd;text-transform:uppercase;margin:0 0 16px}.pair{display:flex;flex-wrap:wrap;gap:26px;align-items:flex-start}.copy{width:552px;max-width:100%;overflow-wrap:anywhere}.mobile{width:334px;font-size:14px}section{border:1px solid #44444c;border-left:4px solid;border-radius:12px;padding:16px;background:#2c2d34;display:grid;gap:12px;grid-template-columns:minmax(0,1fr);margin:7px 0}.mobile section{padding:12px}img{border-radius:8px;display:block;width:100%}hr{width:100%;margin:1px 0;border:none;border-top:1px solid #474753}b{color:#fff;font-size:1.23em;line-height:1.8}strong{color:#f5f5fa}code{background:#1b1b20;border-radius:4px;padding:2px 5px}small{color:#b4b4c3}mark{color:#d3c8ff;background:#484368;border-radius:4px;padding:1px 3px}aside i{float:right;display:grid;place-items:center;width:52px;height:52px;margin-left:10px;border-radius:50%;background:#645796;color:white;font:700 22px Segoe UI}nav{display:flex;gap:6px;flex-wrap:wrap}span{font-size:13px;background:#454650;font-weight:600;padding:7px 11px;border-radius:7px;color:white}.style1{background:#5865f2}.style4{background:#ad3640}.select{background:#1f2025;width:100%}@media(max-width:640px){article,main{padding:8px}.pair{gap:10px}}';
const html =
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Hula · Component studies</title><style>' +
  css +
  "</style><main><header><h1>Hula　/　02</h1>Offline mockups · Synthetic profiles · Discord controls final rendering</header>" +
  views
    .map(
      ([title, v], n) =>
        '<article id="view-' +
        n +
        '"><h2>' +
        String(n + 1).padStart(2, "0") +
        "　" +
        title +
        '　·　mockup</h2><div class="pair">' +
        ["Desktop", "Mobile"]
          .map(
            (size) =>
              '<div class="copy ' +
              size.toLowerCase() +
              '"><small>' +
              size +
              "</small>" +
              v.components.map(render).join("") +
              "</div>",
          )
          .join("") +
        "</div></article>",
    )
    .join("") +
  "</main></html>";
mkdirSync("docs/previews", { recursive: true });
writeFileSync("docs/previews/index.html", html);
