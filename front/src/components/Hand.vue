<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import type { Card as CardType } from '../types';
import Card from './Card.vue';
import { stackGroups, slotCount } from '../lib/utils';
import { useStage } from '../composables/useStage';
import { sfx } from '../lib/sfx';

const props = defineProps<{
  cards: CardType[];
  isHuman?: boolean;
  isTurn?: boolean;
  pickIds?: string[];
  suggestCount?: number;
  suggestTotal?: number;
  level?: string;
  canPass?: boolean;
  actionLabel?: string;
}>();

const emit = defineEmits<{
  (e: 'play', cards: CardType[]): void;
  (e: 'pass'): void;
  (e: 'suggest'): void;
}>();

const selectedCards = ref<Set<string>>(new Set());
const keyOf = (card: CardType) => card.uid || card.id;

watch(() => props.pickIds, (ids) => {
  if (!ids?.length) return;
  selectedCards.value = new Set(ids);
});

const sortedCards = computed(() => props.cards ?? []);
const stacks = computed(() => stackGroups(sortedCards.value));
const { stage, compact } = useStage();

const CARD_ASPECT = 116 / 159;
// 必须与 style.css 的 --card-h-large 保持一致，否则间距按旧牌高算会把牌挤成一团。
const cardHeight = computed(() =>
  compact.value ? stage.h * 0.23 : Math.min(138, stage.h * 0.19),
);
const cardWidth = computed(() => cardHeight.value * CARD_ASPECT);
const dupStep = computed(() => cardHeight.value * (compact.value ? 0.22 : 0.2));

const overlapOffset = computed(() => {
  const n = slotCount(sortedCards.value);
  if (n <= 1) return 0;
  const available = (stage.w || 1280) - (compact.value ? 40 : 64);
  const maxStep = cardWidth.value * (compact.value ? 0.3 : 0.38);
  const fitStep = (available - cardWidth.value) / (n - 1);
  const step = Math.max(Math.min(fitStep, maxStep), cardWidth.value * 0.28);
  return step - cardWidth.value;
});

const stripWidth = computed(() => {
  const n = slotCount(sortedCards.value);
  if (n <= 0) return 0;
  return (n - 1) * (cardWidth.value + overlapOffset.value) + cardWidth.value;
});

const cardStyles = computed(() => {
  const list = sortedCards.value;
  const width = cardWidth.value;
  const step = width + overlapOffset.value;
  const slots = new Map<string, number>();
  let nextSlot = 0;
  const slotOf = list.map((card) => {
    const key = card.rank;
    if (!slots.has(key)) slots.set(key, nextSlot++);
    return slots.get(key)!;
  });

  let prevX = 0;
  return list.map((_, index) => {
    const x = slotOf[index] * step;
    const marginLeft = index === 0 ? 0 : x - (prevX + width);
    prevX = x;
    const stack = stacks.value[index];
    return {
      marginLeft: `${marginLeft}px`,
      marginBottom: `${(stack?.lift ?? 0) * dupStep.value}px`,
      zIndex: slotOf[index] * 10 + (stack?.layer ?? 0),
    };
  });
});

const dragStartIndex = ref<number | null>(null);
const dragCurrentIndex = ref<number | null>(null);
const dragMoved = ref(false);
let dragStartSelected = false;

const applyRange = (from: number, to: number) => {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const next = new Set(selectedCards.value);
  for (let i = lo; i <= hi; i++) {
    const card = sortedCards.value[i];
    if (!card) continue;
    if (dragStartSelected) next.delete(keyOf(card));
    else next.add(keyOf(card));
  }
  selectedCards.value = next;
};

const indexAtPoint = (x: number, y: number): number | null => {
  const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-card-index]');
  const raw = target?.dataset.cardIndex;
  return raw === undefined ? null : Number(raw);
};

const removeDragListeners = () => {
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  window.removeEventListener('pointercancel', onPointerUp);
};

const onPointerDown = (event: PointerEvent, index: number) => {
  if (!props.isHuman || !props.isTurn) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  event.preventDefault();
  dragStartIndex.value = index;
  dragCurrentIndex.value = index;
  dragMoved.value = false;
  dragStartSelected = selectedCards.value.has(keyOf(sortedCards.value[index]));
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
};

const onPointerMove = (event: PointerEvent) => {
  const start = dragStartIndex.value;
  if (start === null) return;
  const index = indexAtPoint(event.clientX, event.clientY);
  if (index === null) return;
  if (index !== dragCurrentIndex.value) {
    dragCurrentIndex.value = index;
    dragMoved.value = true;
  }
  if (dragMoved.value) applyRange(start, index);
};

const onPointerUp = () => {
  const start = dragStartIndex.value;
  if (start === null) return;
  if (!dragMoved.value) {
    const card = sortedCards.value[start];
    if (card) {
      const next = new Set(selectedCards.value);
      const key = keyOf(card);
      if (dragStartSelected) next.delete(key);
      else next.add(key);
      selectedCards.value = next;
    }
  }
  dragStartIndex.value = null;
  dragCurrentIndex.value = null;
  removeDragListeners();
};

onBeforeUnmount(removeDragListeners);

const playSelected = () => {
  sfx.play('click');
  emit('play', props.cards.filter((card) => selectedCards.value.has(keyOf(card))));
  selectedCards.value.clear();
};

const pass = () => {
  sfx.play('click');
  emit('pass');
  selectedCards.value.clear();
};

const cancelSelection = () => {
  sfx.play('click');
  selectedCards.value.clear();
};

const askSuggest = () => {
  sfx.play('suggest');
  emit('suggest');
};

const canPlay = computed(() => selectedCards.value.size > 0 && !!props.isTurn);
</script>

<template>
  <div class="flex flex-col items-center w-full" :class="compact ? 'gap-1' : 'gap-4'">
    <div v-if="isHuman && isTurn" class="flex z-50" :class="compact ? 'gap-2' : 'gap-3'">
      <button
        v-if="canPass !== false"
        @click="pass"
        class="bg-gray-500 hover:bg-gray-600 text-white rounded-full font-bold shadow-lg"
        :class="compact ? 'px-4 py-1 text-sm' : 'px-5 py-2'"
      >
        过牌
      </button>
      <button
        @click="cancelSelection"
        class="bg-red-500 hover:bg-red-600 text-white rounded-full font-bold shadow-lg"
        :class="[compact ? 'px-4 py-1 text-sm' : 'px-5 py-2', selectedCards.size === 0 ? 'invisible' : '']"
        :disabled="selectedCards.size === 0"
      >
        取消
      </button>
      <button
        @click="playSelected"
        :disabled="!canPlay"
        class="bg-green-500 hover:bg-green-600 disabled:bg-gray-400 text-white rounded-full font-bold shadow-lg disabled:cursor-not-allowed"
        :class="compact ? 'px-4 py-1 text-sm' : 'px-5 py-2'"
      >
        {{ actionLabel || '出牌' }}
      </button>
      <button
        @click="askSuggest"
        class="bg-amber-500 hover:bg-amber-600 text-white rounded-full font-bold shadow-lg"
        :class="compact ? 'px-3 py-1 text-sm' : 'px-4 py-2'"
      >
        推荐{{ suggestTotal ? ` ${suggestCount}/${suggestTotal}` : '' }}
      </button>
    </div>

    <div class="w-full overflow-x-auto overflow-y-hidden hand-strip">
      <div
        class="flex items-end justify-start shrink-0 mx-auto"
        :class="compact ? 'px-2 pt-1 pb-1' : 'px-6 pt-6 pb-2'"
        :style="{ width: `${stripWidth + (compact ? 16 : 48)}px` }"
      >
        <div
          v-for="(card, index) in sortedCards"
          :key="keyOf(card)"
          :data-card-index="index"
          class="transition-all duration-300 touch-none select-none"
          :style="cardStyles[index]"
          @pointerdown="onPointerDown($event, index)"
        >
          <Card
            :card="card"
            :isSelected="selectedCards.has(keyOf(card))"
            :size="isHuman ? 'large' : 'small'"
            :level="level"
          />
        </div>
      </div>
    </div>
  </div>
</template>
