"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface PlayerInfo {
  id: string;
  name: string;
  groupId: string;
}

interface GameStore {
  player: PlayerInfo | null;
  setPlayer: (player: PlayerInfo) => void;
  clearPlayer: () => void;
}

export const useGameStore = create<GameStore>()(
  persist(
    (set) => ({
      player: null,
      setPlayer: (player) => set({ player }),
      clearPlayer: () => set({ player: null }),
    }),
    { name: "game-store" }
  )
);
