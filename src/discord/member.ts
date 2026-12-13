import {
  PermissionFlagsBits as P,
  type GuildMember,
  type Role,
} from "discord.js";
import { UserError } from "../common.js";
import type { MemberPort } from "../modules/roles.js";
export function requireAdmin(
  permissions: { has: (permission: bigint) => boolean } | null,
) {
  if (!permissions?.has(P.Administrator))
    throw new UserError("This command requires a server administrator.");
}
export function safeRole(role: Role | null | undefined) {
  const memberPermissions =
    P.ViewChannel |
    P.ReadMessageHistory |
    P.SendMessages |
    P.UseApplicationCommands |
    P.AddReactions |
    P.EmbedLinks |
    P.AttachFiles |
    P.Connect |
    P.Speak |
    P.UseVAD |
    P.UseExternalEmojis |
    P.UseExternalStickers |
    P.SendMessagesInThreads |
    P.ChangeNickname;
  if (
    !role ||
    !role.editable ||
    role.id === role.guild.id ||
    role.managed ||
    (role.permissions.bitfield & ~memberPermissions) !== 0n
  )
    throw new UserError(
      "Select a member role below Hula with ordinary chat or voice permissions. Keep staff permissions on separate roles.",
    );
  return role;
}
export function memberPort(m: GuildMember): MemberPort {
  const ids = new Set(m.roles.cache.keys());
  return {
    id: m.id,
    guild: m.guild.id,
    username: m.user.discriminator === "0" ? m.user.username : m.user.tag,
    avatar: m.displayAvatarURL({ size: 128 }),
    canNick:
      m.manageable && !!m.guild.members.me?.permissions.has(P.ManageNicknames),
    nickname: m.nickname,
    roleIds: ids,
    hasMatchmakingAccess(id) {
      const channel = id && m.guild.channels.cache.get(id);
      return (
        !!channel &&
        !channel.isThread() &&
        channel
          .permissionsFor(m)
          .has([P.ViewChannel, P.SendMessages, P.UseApplicationCommands])
      );
    },
    check(roles, nick) {
      const perms = m.guild.members.me?.permissions;
      if (
        (roles.length && !perms?.has(P.ManageRoles)) ||
        (nick && (!perms?.has(P.ManageNicknames) || !m.manageable))
      )
        throw new UserError(
          "Hula needs permission and a higher role to update this member. Ask a server administrator.",
        );
      for (const id of roles) safeRole(m.guild.roles.cache.get(id));
    },
    async add(id) {
      m = await m.roles.add(id, "Hula role synchronization");
      ids.add(id);
    },
    async remove(id) {
      m = await m.roles.remove(id, "Hula role synchronization");
      ids.delete(id);
    },
    async nick(value) {
      await m.setNickname(value, "Hula Minecraft association");
    },
  };
}
