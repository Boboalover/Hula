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
        s.setName("prestiges").setDescription("Preview named prestige roles"),
      )
      .addSubcommand((s) =>
        s.setName("fkdr").setDescription("Preview lifetime FKDR brackets"),
      )
      .addSubcommand((s) =>
        s.setName("reputation").setDescription("Preview Urchin roles"),
      )
      .addSubcommand((s) =>
        s
          .setName("validate")
          .setDescription("Check configuration and permissions"),
      )
      .addSubcommand((s) =>
        s
          .setName("export")
          .setDescription("Download this server’s configuration"),
      )
      .addSubcommand((s) =>
        s
          .setName("import")
          .setDescription("Review a configuration from this server")
          .addAttachmentOption((o) =>
            o
              .setName("file")
              .setDescription("Hula JSON export")
              .setRequired(true),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("logs")
          .addBooleanOption((o) =>
            o
              .setName("confirm")
              .setDescription(
                "Confirm replacing or retiring existing settings",
              ),
          )
          .setDescription(
            "Select a private administrator channel or omit to disable",
          )
          .addChannelOption((o) =>
            o
              .setName("channel")
              .setDescription("Private staff logs")
              .addChannelTypes(ChannelType.GuildText),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("status")
          .setDescription("View channel and role configuration")
          .addIntegerOption((o) =>
            o
              .setName("page")
              .setDescription("Role mapping page")
              .setMinValue(1),
          ),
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
          )
          .addBooleanOption((o) =>
            o
              .setName("confirm")
              .setDescription(
                "Confirm replacing or retiring existing settings",
              ),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("matchmaking")
          .addBooleanOption((o) =>
            o
              .setName("confirm")
              .setDescription(
                "Confirm replacing or retiring existing settings",
              ),
          )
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
                "Optional mentionable BedWars role for all LF posts",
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
                "verified, unverified, stars:100, fkdr:3, tagged, or tag:S (BC, CC, CONF, RN, C)",
              )
              .setMaxLength(40)
              .setRequired(true),
          )
          .addRoleOption((o) =>
            o
              .setName("role")
              .setDescription("Existing role; omit to retire this mapping"),
          )
          .addBooleanOption((o) =>
            o
              .setName("confirm")
              .setDescription(
                "Confirm replacing or retiring existing settings",
              ),
          ),
      ),
    adminCmd("admin", "Manage an account association")
      .addSubcommand((s) =>
        s
          .setName("diagnose")
          .setDescription("Check local server or member health")
          .addUserOption((o) =>
            o.setName("member").setDescription("Inspect this member"),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("verify")
          .setDescription("Approve a Minecraft association for a member")
          .addUserOption((o) =>
            o
              .setName("member")
              .setDescription("Member receiving the roles")
              .setRequired(true),
          )
          .addStringOption((o) =>
            o
              .setName("ign")
              .setDescription("Minecraft Java username")
              .setMaxLength(16)
              .setRequired(true),
          )
          .addStringOption((o) =>
            o
              .setName("reason")
              .setDescription(
                "Optional administrative note. Exclude credentials and personal details.",
              )
              .setMaxLength(240),
          ),
      )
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
