import type { Mapping } from "../database.js";
import { UserError } from "../common.js";
import type { Player, Tag } from "../integrations/providers.js";
export interface MemberPort {
  hasMatchmakingAccess: (channel: string | null) => boolean;
  id: string;
  guild: string;
  username: string;
  roleIds: Set<string>;
  nickname: string | null;
  check: (roles: string[], nick: boolean) => void;
  add: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  nick: (name: string | null) => Promise<void>;
}
export function fkdr(k: number, d: number) {
  return d ? k / d : k ? Infinity : 0;
}
function bracket(maps: Mapping[], type: string, value: number) {
  const rows = maps
    .filter((m) => m.active && m.slot.startsWith(type + ":"))
    .map((m) => ({ min: Number(m.slot.split(":")[1]), role: m.role }))
    .sort((a, b) => a.min - b.min);
  if (rows[0]?.min !== 0)
    throw new UserError(
      "Ask an administrator to configure the zero and higher " +
        type +
        " brackets.",
    );
  return rows.filter((r) => r.min <= value).at(-1)!.role;
}
export function roles(
  maps: Mapping[],
  p: Pick<Player, "stars" | "kills" | "deaths">,
  tags: Tag[] | undefined,
) {
  const bySlot = new Map(
    maps.filter((m) => m.active).map((m) => [m.slot, m.role]),
  );
  function need(slot: string) {
    const role = bySlot.get(slot);
    if (!role)
      throw new UserError("Ask an administrator to map the " + slot + " role.");
    return role;
  }
  const stars = bracket(maps, "stars", p.stars),
    ratio = bracket(maps, "fkdr", fkdr(p.kills, p.deaths)),
    verified = need("verified");
  const wanted = [stars, ratio, verified];
  if (tags?.length)
    wanted.push(need("tagged"), ...tags.map((t) => need("tag:" + t)));
  const managed = maps
    .filter(
      (m) =>
        m.slot !== "unverified" &&
        (tags !== undefined ||
          !(m.slot === "tagged" || m.slot.startsWith("tag:"))),
    )
    .map((m) => m.role);
  return { managed, wanted, stars, fkdr: ratio, verified };
}
export async function apply(
  member: MemberPort,
  managed: string[],
  wanted: string[],
  nick: string | null | undefined,
) {
  const remove = managed.filter(
      (r) => member.roleIds.has(r) && !wanted.includes(r),
    ),
    add = wanted.filter((r) => !member.roleIds.has(r));
  const changeNick = nick !== undefined && member.nickname !== nick;
  member.check([...remove, ...add], changeNick);
  for (const r of remove) await member.remove(r);
  if (changeNick) await member.nick(nick);
  for (const r of add) await member.add(r);
}
