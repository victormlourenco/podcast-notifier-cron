export interface Env {
  PODCAST_KV: KVNamespace;
  TELEGRAM_BOT_TOKEN: string;
  [key: string]: string | KVNamespace | undefined;
}

export interface PodcastConfigDefinition {
  id: string;
  name: string;
  enabled: boolean;
}

export interface PodcastConfig extends PodcastConfigDefinition {
  rss: string;
  telegramChatIds: string[];
}

export interface Episode {
  guid: string;
  title: string;
  description: string;
  link: string;
  publishedAt: string | null;
  podcastName: string;
}

export interface PodcastState {
  lastGuid: string;
  lastPublished: string | null;
  updatedAt: string;
}

export interface ProcessResult {
  podcastId: string;
  status: "notified" | "unchanged" | "initialized" | "skipped" | "error";
  message?: string;
}

export interface NotificationPayload {
  podcastName: string;
  title: string;
  description: string;
}
