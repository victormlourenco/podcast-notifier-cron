import { XMLParser } from "fast-xml-parser";

import type { Episode } from "./models";
import { stripHtml, toIsoDate } from "./utils";

const USER_AGENT = "podcast-notifier-cron/1.0";

interface RawEnclosure {
  "@_url"?: string;
}

interface RawRssItem {
  guid?: string | { "#text"?: string; "@_isPermaLink"?: string };
  title?: string;
  description?: string;
  summary?: string;
  "content:encoded"?: string;
  "itunes:summary"?: string;
  link?: string;
  pubDate?: string;
  "dc:date"?: string;
  published?: string;
  updated?: string;
  enclosure?: RawEnclosure | RawEnclosure[];
}

interface RawRssChannel {
  title?: string;
  item?: RawRssItem | RawRssItem[];
}

interface RawRssFeed {
  rss?: { channel?: RawRssChannel };
  feed?: {
    title?: string;
    entry?: RawRssItem | RawRssItem[];
  };
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  trimValues: true,
  parseTagValue: false,
});

function asArray<T>(value: T | T[] | undefined): T[] {
  if (!value) {
    return [];
  }

  return Array.isArray(value) ? value : [value];
}

function readText(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }

  if (value && typeof value === "object" && "#text" in value) {
    const text = (value as { "#text"?: string })["#text"];
    return typeof text === "string" ? text.trim() : "";
  }

  return "";
}

function readGuid(item: RawRssItem): string {
  return readText(item.guid);
}

function readEnclosureUrl(item: RawRssItem): string {
  const enclosure = item.enclosure;
  if (!enclosure) {
    return "";
  }

  const first = Array.isArray(enclosure) ? enclosure[0] : enclosure;
  const url = first?.["@_url"];
  return typeof url === "string" ? url.trim() : "";
}

function readLink(item: RawRssItem): string {
  const directLink = readText(item.link);
  if (directLink) {
    return directLink;
  }

  if (item.link && typeof item.link === "object" && "@_href" in item.link) {
    const href = (item.link as { "@_href"?: string })["@_href"];
    if (typeof href === "string" && href.trim()) {
      return href.trim();
    }
  }

  return readEnclosureUrl(item);
}

function readPublishedAt(item: RawRssItem): string | null {
  return toIsoDate(
    readText(item.pubDate) ||
      readText(item["dc:date"]) ||
      readText(item.published) ||
      readText(item.updated),
  );
}

function readDescription(item: RawRssItem): string {
  const candidates = [
    readText(item.description),
    readText(item["itunes:summary"]),
    readText(item["content:encoded"]),
    readText(item.summary),
  ];

  for (const candidate of candidates) {
    const cleaned = stripHtml(candidate);
    if (cleaned) {
      return cleaned;
    }
  }

  return "";
}

function normalizeItem(item: RawRssItem, podcastName: string): Episode {
  const title = stripHtml(readText(item.title));

  return {
    guid: readGuid(item),
    title: title || "Episódio sem título",
    description: readDescription(item),
    link: readLink(item),
    publishedAt: readPublishedAt(item),
    podcastName,
  };
}

function pickLatestItem(items: RawRssItem[]): RawRssItem {
  if (items.length === 1) {
    return items[0];
  }

  return items.reduce((latest, current) => {
    const latestDate = readPublishedAt(latest);
    const currentDate = readPublishedAt(current);

    if (!latestDate) {
      return current;
    }

    if (!currentDate) {
      return latest;
    }

    return new Date(currentDate) > new Date(latestDate) ? current : latest;
  });
}

function extractLatestItem(feed: RawRssFeed): {
  item: RawRssItem;
  podcastName: string;
} | null {
  const rssChannel = feed.rss?.channel;
  if (rssChannel) {
    const items = asArray(rssChannel.item);
    if (items.length === 0) {
      return null;
    }

    const podcastName = stripHtml(readText(rssChannel.title)) || "Podcast";
    return { item: pickLatestItem(items), podcastName };
  }

  const atomFeed = feed.feed;
  if (atomFeed) {
    const entries = asArray(atomFeed.entry);
    if (entries.length === 0) {
      return null;
    }

    const podcastName = stripHtml(readText(atomFeed.title)) || "Podcast";
    return { item: pickLatestItem(entries), podcastName };
  }

  return null;
}

export async function fetchLatestEpisode(rssUrl: string): Promise<Episode> {
  const response = await fetch(rssUrl, {
    headers: {
      Accept:
        "application/rss+xml, application/atom+xml, application/xml, text/xml",
      "User-Agent": USER_AGENT,
    },
  });

  if (!response.ok) {
    throw new Error(`RSS fetch failed (${response.status}) for ${rssUrl}`);
  }

  const xml = await response.text();
  const parsed = parser.parse(xml) as RawRssFeed;
  const latest = extractLatestItem(parsed);

  if (!latest) {
    throw new Error(`No episodes found in feed: ${rssUrl}`);
  }

  return normalizeItem(latest.item, latest.podcastName);
}
