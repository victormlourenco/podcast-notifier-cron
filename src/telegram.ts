import type { NotificationPayload } from "./models";

export interface TelegramClient {
  sendMessage(chatId: string, text: string): Promise<void>;
}

export function createTelegramClient(botToken: string): TelegramClient {
  const apiBase = `https://api.telegram.org/bot${botToken}`;

  return {
    async sendMessage(chatId: string, text: string): Promise<void> {
      const response = await fetch(`${apiBase}/sendMessage`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          disable_web_page_preview: false,
        }),
      });

      if (!response.ok) {
        const body = await response.text();
        throw new Error(
          `Telegram API error (${response.status}) for chat ${chatId}: ${body}`,
        );
      }
    },
  };
}

export function formatEpisodeNotification(
  payload: NotificationPayload,
): string {
  return [
    `🎙️${payload.podcastName}`,
    "",
    payload.title,
    "",
    payload.description,
  ].join("\n");
}

export async function sendEpisodeNotification(
  client: TelegramClient,
  chatIds: string[],
  payload: NotificationPayload,
): Promise<void> {
  const message = formatEpisodeNotification(payload);
  const errors: string[] = [];

  for (const chatId of chatIds) {
    try {
      await client.sendMessage(chatId, message);
      console.log(`Notification sent to chat ${chatId}`);
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : "Unknown Telegram error";
      console.error(`Failed to send to chat ${chatId}: ${reason}`);
      errors.push(`${chatId}: ${reason}`);
    }
  }

  if (errors.length === chatIds.length) {
    throw new Error(`All Telegram deliveries failed: ${errors.join("; ")}`);
  }

  if (errors.length > 0) {
    console.warn(
      `Partial Telegram delivery failure (${errors.length}/${chatIds.length})`,
    );
  }
}
