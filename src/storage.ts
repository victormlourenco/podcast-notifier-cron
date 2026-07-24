import type { PodcastState } from "./models";
import { storageKey } from "./utils";

export interface PodcastStorage {
  getState(podcastId: string): Promise<PodcastState | null>;
  saveState(
    podcastId: string,
    state: Omit<PodcastState, "updatedAt">,
  ): Promise<void>;
}

export function createPodcastStorage(kv: KVNamespace): PodcastStorage {
  return {
    async getState(podcastId: string): Promise<PodcastState | null> {
      const raw = await kv.get(storageKey(podcastId), "json");
      if (!raw) {
        return null;
      }

      const state = raw as PodcastState;
      if (!state.lastGuid) {
        return null;
      }

      return state;
    },

    async saveState(
      podcastId: string,
      state: Omit<PodcastState, "updatedAt">,
    ): Promise<void> {
      const payload: PodcastState = {
        ...state,
        updatedAt: new Date().toISOString(),
      };

      await kv.put(storageKey(podcastId), JSON.stringify(payload));
    },
  };
}
