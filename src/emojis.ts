import { readFileSync } from "node:fs";
import { REST, Routes } from "discord.js";
import { config } from "./configuration.js";
import { log } from "./common.js";
async function upload() {
  const c = config();
  const api = new REST({ version: "10" }).setToken(c.DISCORD_TOKEN);
  const route = Routes.applicationEmojis(c.DISCORD_CLIENT_ID);
  const { items } = (await api.get(route)) as { items: { name: string }[] };
  const existing = new Set(items.map((i) => i.name));
  const dir = new URL("../assets/", import.meta.url);
  const { icons } = JSON.parse(
    readFileSync(new URL("manifest.json", dir), "utf8"),
  ) as { icons: { name: string; file: string }[] };
  let added = 0;
  for (const { name, file } of icons) {
    if (existing.has(name)) continue;
    if (items.length + added >= 2000) throw new Error("Capacity reached");
    const image = readFileSync(new URL(file, dir));
    if (image.length > 256 * 1024) throw new Error("Oversized image");
    await api.post(route, {
      body: {
        name,
        image: "data:image/png;base64," + image.toString("base64"),
      },
    });
    existing.add(name);
    added++;
  }
  log("emoji_upload_complete", "info", { added });
}
upload().catch(() => {
  log("emoji_upload_failed_check_credentials_and_capacity", "error");
  process.exitCode = 1;
});
