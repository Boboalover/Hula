import { vi } from "vitest";
import { Store } from "../src/database.js";
import { Accounts } from "../src/modules/accounts.js";
import type { MemberPort } from "../src/modules/roles.js";
import {
  parsePlayer,
  type Providers,
  type Tag,
} from "../src/integrations/providers.js";
export const uuid = "a37f814281514c34861762aca4de23ac";
export const raw = {
  success: true,
  player: {
    uuid,
    displayname: "BridgeFern",
    socialMedia: { links: { DISCORD: "bridge.fern" } },
    achievements: { bedwars_level: 208 },
    stats: {
      Bedwars: { final_kills_bedwars: 1300, final_deaths_bedwars: 250 },
    },
  },
};
export function fixture(path = ":memory:") {
  const store = new Store(path);
  store.guild("guild");
  for (const slot of [
    "verified",
    "stars:0",
    "stars:100",
    "stars:200",
    "fkdr:0",
    "fkdr:1",
    "fkdr:5",
    "fkdr:30",
    "tagged",
    "tag:C",
    "tag:RN",
    "tag:S",
    "tag:CONF",
    "tag:CC",
    "tag:BC",
  ])
    store.db
      .prepare("INSERT OR IGNORE INTO mappings VALUES (?,?,?,1)")
      .run("guild", slot, slot + "-role");
  const api = {
    resolve: vi.fn(async () => ({ id: uuid, name: "BridgeFern" })),
    player: vi.fn(async () => parsePlayer(raw, uuid)),
    tags: vi.fn(async (): Promise<Tag[]> => ["RN", "C"]),
  } satisfies Providers;
  const m: MemberPort = {
    hasMatchmakingAccess: (channel) => !!channel,
    id: "123",
    guild: "guild",
    username: "bridge.fern",
    nickname: null,
    roleIds: new Set(["friends", "stars:100-role"]),
    check: vi.fn(),
    async add(id) {
      this.roleIds.add(id);
    },
    async remove(id) {
      this.roleIds.delete(id);
    },
    async nick(nick) {
      this.nickname = nick;
    },
  };
  return { store, api, m, accounts: new Accounts(store, api) };
}
