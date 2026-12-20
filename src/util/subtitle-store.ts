import { create } from "zustand";
import { persist, type PersistStorage } from "zustand/middleware";
import type { SubtitleEntry } from "../model";
import { idbDel, idbGet, idbSet } from "./indexed-db-store";

interface PersistedSubtitles {
  subtitles: SubtitleEntry[];
}

const idbStorage: PersistStorage<PersistedSubtitles> = {
  getItem: async (name) => {
    const state = await idbGet<PersistedSubtitles>(name);

    if (!state) {
      return null;
    }

    return { state, version: 0 };
  },
  setItem: (name, value) => idbSet(name, value.state),
  removeItem: (name) => idbDel(name),
};

interface SubtitleStore extends PersistedSubtitles {
  setSubtitles: (subtitles: SubtitleEntry[]) => void;
  appendSubtitles: (entries: SubtitleEntry[]) => void;
  moveSubtitle: (from: number, to: number) => void;
  updateSubtitle: (entry: Partial<SubtitleEntry> & Pick<SubtitleEntry, "id">) => void;
  removeSubtitle: (id: string) => void;
}

export const useSubtitleStore = create<SubtitleStore>()(
  persist(
    (set) => ({
      subtitles: [],

      setSubtitles: (subtitles) => set({ subtitles }),
      appendSubtitles: (entries) =>
        set((state) => ({ subtitles: [...state.subtitles, ...entries] })),

      moveSubtitle: (from, to) => {
        if (to < 0 || from === to) {
          return;
        }

        set((state) => {
          const next = [...state.subtitles];
          const [moved] = next.splice(from, 1);
          if (!moved) {
            return state;
          }

          next.splice(to, 0, moved);
          return { subtitles: next };
        });
      },

      updateSubtitle: (entry) => {
        const { id, ...patch } = entry;

        set((state) => ({
          subtitles: state.subtitles.map((item) => {
            if (item.id !== id) {
              return item;
            }

            return { ...item, ...patch };
          }),
        }));
      },

      removeSubtitle: (id) => {
        set((state) => ({ subtitles: state.subtitles.filter((item) => item.id !== id) }));
      },
    }),
    {
      name: "subtitles",
      storage: idbStorage,
      partialize: (state): PersistedSubtitles => ({
        subtitles: state.subtitles,
      }),
    },
  ),
);
