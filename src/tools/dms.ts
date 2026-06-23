import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { DiscordClient } from "../client.js";
import { displayName, formatDMList, formatMessage } from "../formatters.js";
import { sortChannelsByRecency, toolError, toolResult } from "./helpers.js";

export function registerDMTools(
  server: McpServer,
  client: DiscordClient,
): void {
  server.tool(
    "discord_list_dms",
    "List your DM conversations, most recently active first. Returns the other user's name, the channel ID needed to read or send messages, and when each conversation last had a message.",
    {
      limit: z
        .number()
        .min(1)
        .max(50)
        .optional()
        .describe("Number of DM channels to return (default 20)."),
      sort: z
        .enum(["recent", "default"])
        .optional()
        .describe(
          "Sort order. 'recent' (default) lists the most recently active conversations first; 'default' keeps Discord's native channel order.",
        ),
    },
    async ({ limit, sort }) => {
      const channels = await client.getDMChannels();
      // Sort BEFORE slicing so the most recently active conversations survive
      // the limit, even when there are more DM channels than `limit`.
      const ordered =
        (sort ?? "recent") === "recent"
          ? sortChannelsByRecency(channels)
          : channels;
      const trimmed = ordered.slice(0, limit ?? 20);
      return toolResult(formatDMList(trimmed));
    },
  );

  server.tool(
    "discord_send_dm",
    "Send a direct message to a user. Provide user_id to open a new DM, or channel_id if you already have the DM channel from discord_list_dms.",
    {
      user_id: z
        .string()
        .optional()
        .describe("User ID to DM. Creates a DM channel if needed."),
      channel_id: z
        .string()
        .optional()
        .describe("Existing DM channel ID (from discord_list_dms)."),
      content: z.string().describe("Message content."),
    },
    async ({ user_id, channel_id, content }) => {
      if (!user_id && !channel_id) {
        return toolError(
          "Provide either user_id or channel_id. Use discord_list_dms to find channel IDs.",
        );
      }

      let targetChannelId = channel_id;
      let recipientName = "user";

      if (user_id && !channel_id) {
        const dmChannel = await client.createDM(user_id);
        targetChannelId = dmChannel.id;
        if (dmChannel.recipients?.[0]) {
          recipientName = displayName(dmChannel.recipients[0]);
        }
      }

      const msg = await client.sendMessage(targetChannelId!, content);
      return toolResult(
        `DM sent to ${recipientName} (ID: ${msg.id}).\n${formatMessage(msg)}`,
      );
    },
  );
}
