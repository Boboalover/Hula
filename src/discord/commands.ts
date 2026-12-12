import {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { modes } from "../modules/matchmaking.js";
const cmd = (name: string, description: string) =>
  new SlashCommandBuilder().setName(name).setDescription(description);
const adminCmd = (name: string, description: string) =>
  cmd(name, description).setDefaultMemberPermissions(
    PermissionFlagsBits.Administrator,
  );
export function commands(other: boolean) {
  return [
    cmd("help", "How to verify and find teammates"),
    cmd("unlink", "Remove your association and Hula roles"),
    cmd("refresh", "Synchronize your nickname and roles"),
    cmd("lf", "Find teammates in the matchmaking channel")
      .addStringOption((o) =>
        o
          .setName("mode")
          .setDescription("BedWars mode")
          .setRequired(true)
          .addChoices(
            ...modes
              .filter((v) => other || v !== "Other")
              .map((v) => ({ name: v, value: v })),
          ),
      )
      .addIntegerOption((o) =>
        o
          .setName("stars")
          .setDescription("Minimum BedWars stars")
          .setMinValue(0)
          .setMaxValue(100000),
      )
      .addNumberOption((o) =>
        o
          .setName("fkdr")
          .setDescription("Minimum lifetime FKDR")
          .setMinValue(0)
          .setMaxValue(1000000),
      )
      .addStringOption((o) =>
        o
          .setName("message")
          .setDescription("Optional note to teammates")
          .setMinLength(1)
          .setMaxLength(300),
      ),
    adminCmd("setup", "Configure Hula in this server")
      .addSubcommand((s) =>
        s
          .setName("notifications")
          .setDescription(
            "Map an exact LF minimum to an existing opt-in notification role",
          )
          .addStringOption((o) =>
            o
              .setName("metric")
              .setDescription("Requirement")
              .setRequired(true)
              .addChoices(
                { name: "Stars", value: "stars" },
                { name: "Lifetime FKDR", value: "fkdr" },
              ),
          )
          .addNumberOption((o) =>
            o
              .setName("minimum")
              .setDescription("Exact minimum requested by the post")
              .setMinValue(0)
              .setMaxValue(1000000)
              .setRequired(true),
          )
          .addRoleOption((o) =>
            o
              .setName("role")
              .setDescription(
                "Existing opt-in role; omit to remove this mapping",
              ),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("status")
          .setDescription("View channel and role configuration"),
      )
      .addSubcommand((s) =>
        s
          .setName("verification")
          .setDescription("Publish or repair the Verify panel")
          .addChannelOption((o) =>
            o
              .setName("channel")
              .setDescription("Verification channel")
              .setRequired(true)
              .addChannelTypes(ChannelType.GuildText),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("matchmaking")
          .setDescription(
            "Configure the verified LF channel; omit channel to create or reuse it",
          )
          .addChannelOption((o) =>
            o
              .setName("channel")
              .setDescription("Existing dedicated text channel")
              .addChannelTypes(ChannelType.GuildText),
          )
          .addRoleOption((o) =>
            o
              .setName("notify")
              .setDescription(
                "Optional self-selected, mentionable LF role for unrestricted posts",
              ),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("roles")
          .setDescription("Set or retire a role mapping")
          .addStringOption((o) =>
            o
              .setName("slot")
              .setDescription(
                "verified, stars:100, fkdr:3, tagged, or tag:S (BC, CC, CONF, RN, C)",
              )
              .setMaxLength(40)
              .setRequired(true),
          )
          .addRoleOption((o) =>
            o
              .setName("role")
              .setDescription("Existing role; omit to retire this mapping"),
          ),
      ),
    adminCmd("admin", "Manage an account association")
      .addSubcommand((s) =>
        s
          .setName("status")
          .setDescription("Inspect an association and last reputation sync")
          .addUserOption((o) =>
            o
              .setName("member")
              .setDescription("Discord account")
              .setRequired(true),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("refresh")
          .setDescription("Synchronize one member")
          .addUserOption((o) =>
            o
              .setName("member")
              .setDescription("Discord account")
              .setRequired(true),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("unlink")
          .setDescription("Remove a disputed association")
          .addUserOption((o) =>
            o
              .setName("member")
              .setDescription("Discord account")
              .setRequired(true),
          ),
      ),
  ].map((c) => c.toJSON());
}
