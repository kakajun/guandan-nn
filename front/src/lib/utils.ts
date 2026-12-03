import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Card } from "../types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface CardStack {
  layer: number;
  groupSize: number;
  lift: number;
  isFirst: boolean;
  firstIndex: number;
}

/** 同点数的牌收进同一列，纵向叠放。 */
export function stackGroups(cards: readonly Card[]): CardStack[] {
  const size = new Map<string, number>();
  for (const card of cards) size.set(card.rank, (size.get(card.rank) ?? 0) + 1);

  const seen = new Map<string, number>();
  const firstIndex = new Map<string, number>();

  return cards.map((card, index) => {
    const layer = seen.get(card.rank) ?? 0;
    seen.set(card.rank, layer + 1);
    const groupSize = size.get(card.rank) ?? 1;
    if (!firstIndex.has(card.rank)) firstIndex.set(card.rank, index);

    return {
      layer,
      groupSize,
      lift: groupSize - 1 - layer,
      isFirst: layer === 0,
      firstIndex: firstIndex.get(card.rank) ?? index,
    };
  });
}

export function slotCount(cards: readonly Card[]): number {
  return new Set(cards.map((card) => card.rank)).size;
}

export function rankLabel(rank: string): string {
  if (rank === 'T') return '10';
  if (rank === 'B') return '小王';
  if (rank === 'R') return '大王';
  return rank;
}

export function suitSymbol(suit: string): string {
  return { S: '♠', H: '♥', C: '♣', D: '♦' }[suit] ?? '';
}

export function isRedCard(card: Card): boolean {
  return card.suit === 'H' || card.suit === 'D' || card.rank === 'R';
}
