import { getEnabledPodcasts } from "./config";
import type { Env, PodcastConfig, ProcessResult } from "./models";
import { fetchLatestEpisode } from "./rss";
import { createPodcastStorage } from "./storage";
import {
  createTelegramClient,
  sendEpisodeNotification,
} from "./telegram";
import { resolveEpisodeId } from "./utils";

async function processPodcast(
  podcast: PodcastConfig,
  env: Env,
): Promise<ProcessResult> {
  const storage = createPodcastStorage(env.PODCAST_KV);
  const telegram = createTelegramClient(env.TELEGRAM_BOT_TOKEN);

  const episode = await fetchLatestEpisode(podcast.rss);
  const episodeId = resolveEpisodeId(episode);
  const stored = await storage.getState(podcast.id);

  if (!stored) {
    await storage.saveState(podcast.id, {
      lastGuid: episodeId,
      lastPublished: episode.publishedAt,
    });

    console.log(
      `[${podcast.id}] First run — baseline saved for "${episode.title}"`,
    );

    return {
      podcastId: podcast.id,
      status: "initialized",
      message: episode.title,
    };
  }

  if (stored.lastGuid === episodeId) {
    console.log(`[${podcast.id}] No new episodes`);
    return {
      podcastId: podcast.id,
      status: "unchanged",
    };
  }

  await sendEpisodeNotification(telegram, podcast.telegramChatIds, {
    podcastName: podcast.name || episode.podcastName,
    title: episode.title,
    description: episode.description,
  });

  await storage.saveState(podcast.id, {
    lastGuid: episodeId,
    lastPublished: episode.publishedAt,
  });

  console.log(`[${podcast.id}] Notification sent for "${episode.title}"`);

  return {
    podcastId: podcast.id,
    status: "notified",
    message: episode.title,
  };
}

export async function runNotifier(env: Env): Promise<ProcessResult[]> {
  const enabledPodcasts = getEnabledPodcasts(env);

  if (enabledPodcasts.length === 0) {
    console.log("No enabled podcasts configured");
    return [];
  }

  const results: ProcessResult[] = [];

  for (const podcast of enabledPodcasts) {
    try {
      const result = await processPodcast(podcast, env);
      results.push(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown processing error";

      console.error(`[${podcast.id}] Failed: ${message}`);
      results.push({
        podcastId: podcast.id,
        status: "error",
        message,
      });
    }
  }

  return results;
}
