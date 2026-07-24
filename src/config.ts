import type { Env, PodcastConfig, PodcastConfigDefinition } from "./models";
import { parseCommaSeparatedList } from "./utils";

/**
 * Adicione novos podcasts nesta lista.
 * RSS e chat IDs ficam em secrets — veja README para os nomes das variáveis.
 * Para desativar temporariamente, defina `enabled: false`.
 */
export const podcastDefinitions: PodcastConfigDefinition[] = [
  {
    id: "bunker",
    name: "The Bunker",
    enabled: true,
  },
];

function secretKey(
  podcastId: string,
  suffix: "RSS_URL" | "TELEGRAM_CHAT_IDS",
): string {
  const prefix = podcastId.toUpperCase().replace(/-/g, "_");
  return `${prefix}_${suffix}`;
}

function readSecret(env: Env, key: string): string {
  const value = env[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Missing or empty secret: ${key}`);
  }
  return value.trim();
}

function readChatIds(env: Env, podcastId: string): string[] {
  const chatKey = secretKey(podcastId, "TELEGRAM_CHAT_IDS");
  const chatIds = parseCommaSeparatedList(readSecret(env, chatKey));

  if (chatIds.length === 0) {
    throw new Error(`No Telegram chat IDs configured in secret: ${chatKey}`);
  }

  return chatIds;
}

export function resolvePodcastConfig(
  podcast: PodcastConfigDefinition,
  env: Env,
): PodcastConfig {
  const rssKey = secretKey(podcast.id, "RSS_URL");

  return {
    ...podcast,
    rss: readSecret(env, rssKey),
    telegramChatIds: readChatIds(env, podcast.id),
  };
}

export function getEnabledPodcasts(env: Env): PodcastConfig[] {
  return podcastDefinitions
    .filter((podcast) => podcast.enabled)
    .map((podcast) => resolvePodcastConfig(podcast, env));
}
