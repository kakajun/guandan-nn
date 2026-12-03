import { defineStore } from 'pinia';
import type { GameState, Player, Card, LegalAction, GameStatus, Thinking } from '../types';
import {
  gameApi,
  type GameStateModel,
  type CardModel,
  type ThinkingActionModel,
  type ArrangeGroupModel,
} from '../api/game';
import { sfx } from '../lib/sfx';

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A', 'B', 'R'];
const BOMB_TYPES = new Set(['Bomb', 'StraightFlush', 'FourKings']);

function totalByRank(rank: string): number {
  return rank === 'B' || rank === 'R' ? 2 : 8;
}

function mapCard(card: CardModel): Card {
  return { id: card.id, uid: card.uid || card.id, rank: card.rank, suit: card.suit };
}

/** 后端推荐给的是牌面标签，两副牌要映射回自己手里的具体那一张。 */
function labelsToUids(labels: string[], hand: Card[]): string[] {
  const buckets = new Map<string, Card[]>();
  for (const card of hand) {
    const list = buckets.get(card.id) ?? [];
    list.push(card);
    buckets.set(card.id, list);
  }
  return labels.map((label) => buckets.get(label)?.shift()?.uid ?? label);
}

export const useGameStore = defineStore('game', {
  state: (): GameState & {
    gameId: string | null;
    isAutoPlay: boolean;
    suggestions: ThinkingActionModel[];
    suggestIndex: number;
    suggestedUids: string[];
    suggesting: boolean;
    stateToken: number;
    hasSynced: boolean;
    shakeAt: number;
    playedCounts: Record<string, number>;
    legalActions: LegalAction[];
    handOrder: string[];
    arrangeGroups: ArrangeGroupModel[];
    arrangeEnabled: boolean;
  } => ({
    gameId: null,
    isAutoPlay: false,
    status: 'lobby',
    players: [],
    currentPlayerIndex: -1,
    lastPlayedCards: [],
    lastPlayedCardsByPlayer: [null, null, null, null],
    lastPlayerIndex: null,
    level: '2',
    phase: 'play',
    round: 1,
    message: '',
    legalActions: [],
    finishOrder: [],
    winnerId: null,
    thinking: undefined,
    suggestions: [],
    suggestIndex: -1,
    suggestedUids: [],
    suggesting: false,
    stateToken: 0,
    hasSynced: false,
    shakeAt: 0,
    playedCounts: {},
    handOrder: [],
    arrangeGroups: [],
    arrangeEnabled: false,
  }),

  getters: {
    currentPlayer: (state) => state.players[state.currentPlayerIndex],
    humanPlayer: (state) => state.players.find((p) => p.isHuman),
    /** 智能插牌后的手牌顺序：按分组展平，没出现在顺序里的牌补在最后。 */
    orderedHand: (state) => {
      const hand = state.players.find((p) => p.isHuman)?.hand ?? [];
      if (!state.handOrder.length) return hand;
      const index = new Map(state.handOrder.map((uid, i) => [uid, i]));
      const tail = Number.MAX_SAFE_INTEGER;
      return [...hand].sort(
        (a, b) => (index.get(a.uid) ?? tail) - (index.get(b.uid) ?? tail),
      );
    },
    opponent1: (state) => state.players[1],
    opponent2: (state) => state.players[2],
    opponent3: (state) => state.players[3],
    /** 记牌器：两副牌总量 - 自己手牌 - 已经打出的牌 */
    remainingByRank: (state) => {
      const counts: Record<string, number> = {};
      for (const rank of RANKS) counts[rank] = totalByRank(rank);
      const human = state.players.find((p) => p.isHuman);
      for (const card of human?.hand ?? []) {
        counts[card.rank] = (counts[card.rank] ?? 0) - 1;
      }
      for (const [rank, count] of Object.entries(state.playedCounts)) {
        counts[rank] = (counts[rank] ?? 0) - count;
      }
      for (const rank of RANKS) counts[rank] = Math.max(0, counts[rank] ?? 0);
      return counts;
    },
    canPass: (state) => state.legalActions.some((a) => a.type === 'PASS'),
    isHumanTurn: (state) => state.currentPlayerIndex === 0 && state.status === 'playing',
    actionLabel: (state) => {
      if (state.phase === 'tribute') return '进贡';
      if (state.phase === 'back') return '还贡';
      return '出牌';
    },
  },

  actions: {
    async initGame(modelName?: string) {
      try {
        const state = await gameApi.startGame(modelName);
        this.gameId = state.game_id;
        this.hasSynced = false;
        this.syncState(state);
        sfx.clip('deal');
        if (this.currentPlayerIndex !== 0) this.processAiTurn();
      } catch (error) {
        console.error('启动掼蛋对局失败', error);
      }
    },

    syncState(backend: GameStateModel) {
      const previous = {
        playSig: this.lastPlayedCards.map((card) => card.uid).join(','),
        current: this.currentPlayerIndex,
        status: this.status,
        playType: backend.last_play?.type ?? '',
      };
      const first = !this.hasSynced;

      this.stateToken++;
      this.suggestions = [];
      this.suggestIndex = -1;
      this.suggestedUids = [];
      this.handOrder = [];
      this.arrangeGroups = [];

      this.status = backend.is_over ? 'settlement' : 'playing';
      this.currentPlayerIndex = backend.current_player;
      this.lastPlayerIndex = backend.last_play_player >= 0 ? backend.last_play_player : null;
      this.level = backend.level;
      this.phase = backend.phase;
      this.round = backend.round;
      this.message = backend.message;
      this.finishOrder = backend.finish_order;
      this.winnerId = backend.winner >= 0 ? backend.winner : null;
      this.thinking = backend.thinking ?? undefined;
      this.playedCounts = backend.played_counts ?? {};
      this.legalActions = backend.legal_actions.map((action) => ({
        index: action.index,
        type: action.type,
        rank: action.rank,
        cards: action.cards.map(mapCard),
      }));

      this.lastPlayedCards = backend.last_play ? backend.last_play.cards.map(mapCard) : [];
      this.lastPlayedCardsByPlayer = [null, null, null, null];
      for (let seat = 0; seat < 4; seat++) {
        const play = backend.played_by_seat?.[seat];
        if (play) this.lastPlayedCardsByPlayer[seat] = play.cards.map(mapCard);
      }

      this.players = backend.players.map((player, index) => ({
        id: player.id,
        name: player.name,
        hand: player.hand.map(mapCard),
        cardsCount: player.cards_count,
        isHuman: player.is_human || index === 0,
        isTurn: player.is_turn,
        level: player.level,
        score: player.score,
      }));

      if (!backend.is_over && this.currentPlayerIndex === 0) {
        if (this.legalActions.length === 1 && this.legalActions[0].type === 'PASS') {
          window.setTimeout(() => this.passTurn(), 900);
        } else if (this.isAutoPlay) {
          const token = this.stateToken;
          window.setTimeout(() => {
            if (token !== this.stateToken || !this.isAutoPlay || this.currentPlayerIndex !== 0) return;
            this.triggerAi();
          }, 1200);
        }
      }

      this.playEventSounds(previous, first);

      // 插过牌就保持下去：每次手牌更新后重新算一遍，用户不用每轮重点。
      if (this.arrangeEnabled && !backend.is_over && this.currentPlayerIndex === 0) {
        this.arrangeHand(true);
      }
    },

    playEventSounds(
      previous: { playSig: string; current: number; status: GameStatus; playType: string },
      first: boolean,
    ) {
      this.hasSynced = true;
      if (first) return;

      const signature = this.lastPlayedCards.map((card) => card.uid).join(',');
      if (signature && signature !== previous.playSig) {
        const bomb = BOMB_TYPES.has(previous.playType);
        sfx.clip(bomb ? 'bomb' : 'play', { gain: 0.85 });
        if (bomb) this.shakeAt++;
      } else if (signature && signature === previous.playSig && this.currentPlayerIndex !== previous.current) {
        sfx.clip(this.currentPlayerIndex === 0 ? 'pass_guo' : 'pass_buyao');
      }

      if (this.currentPlayerIndex === 0 && previous.current !== 0 && this.status === 'playing') {
        sfx.clip('turn');
      }
      if (this.status === 'settlement' && previous.status !== 'settlement') {
        window.setTimeout(() => sfx.clip(this.winnerId === 0 ? 'win' : 'lose'), 240);
      }
    },

    toggleAutoPlay() {
      sfx.play('toggle');
      this.isAutoPlay = !this.isAutoPlay;
      if (this.isAutoPlay && this.currentPlayerIndex === 0 && !this.winnerId) {
        window.setTimeout(() => {
          if (this.isAutoPlay && this.currentPlayerIndex === 0) this.triggerAi();
        }, 1000);
      }
    },

    async arrangeHand(silent = false) {
      if (!this.gameId || this.winnerId !== null || !this.isHumanTurn) return;
      try {
        const result = await gameApi.arrange(this.gameId);
        this.handOrder = result.order;
        this.arrangeGroups = result.groups;
        this.arrangeEnabled = true;
        // 插牌后原来的推荐是按旧手牌算的，清掉让下一次重新取
        this.suggestions = [];
        this.suggestIndex = -1;
        this.suggestedUids = [];
        if (!silent) sfx.play('suggest');
      } catch (error) {
        console.error('智能插牌失败', error);
      }
    },

    async cycleSuggestion() {
      if (!this.gameId || this.winnerId !== null || !this.isHumanTurn || this.suggesting) return;
      if (this.suggestions.length === 0) {
        this.suggesting = true;
        const token = this.stateToken;
        try {
          const result = await gameApi.suggest(this.gameId);
          if (token !== this.stateToken) return;
          this.suggestions = (result.top_actions ?? []).filter((action) => action.cards.length > 0);
          this.suggestIndex = 0;
        } catch (error) {
          console.error('推荐出牌失败', error);
          return;
        } finally {
          this.suggesting = false;
        }
      } else {
        this.suggestIndex = (this.suggestIndex + 1) % this.suggestions.length;
      }
      if (this.currentPlayerIndex !== 0) return;
      const hand = this.humanPlayer?.hand ?? [];
      this.suggestedUids = labelsToUids(this.suggestions[this.suggestIndex]?.cards ?? [], hand);
    },

    async playCards(_playerId: string, cards: Card[]) {
      if (!this.gameId) return;
      try {
        const state = await gameApi.playerAction(this.gameId, cards.map((card) => card.id));
        this.syncState(state);
        if (this.currentPlayerIndex !== 0 && !this.winnerId) this.processAiTurn();
      } catch (error) {
        console.error('出牌失败', error);
        alert('这手牌不合法，请按推荐出牌或重新选牌');
      }
    },

    async passTurn() {
      if (!this.gameId) return;
      try {
        const state = await gameApi.playerAction(this.gameId, []);
        this.syncState(state);
        if (this.currentPlayerIndex !== 0 && !this.winnerId) this.processAiTurn();
      } catch (error) {
        console.error('过牌失败', error);
      }
    },

    async triggerAi() {
      if (!this.gameId || this.winnerId !== null) return;
      try {
        const state = await gameApi.triggerAi(this.gameId);
        this.syncState(state);
        if (this.currentPlayerIndex !== 0 && !this.winnerId) this.processAiTurn();
      } catch (error) {
        console.error('托管出牌失败', error);
      }
    },

    async processAiTurn() {
      if (!this.gameId || this.winnerId !== null) return;
      window.setTimeout(async () => {
        try {
          const state = await gameApi.triggerAi(this.gameId!);
          this.syncState(state);
          if (this.currentPlayerIndex !== 0 && !this.winnerId) this.processAiTurn();
        } catch (error) {
          console.error('AI 出牌失败', error);
        }
      }, 700);
    },
  },
});
