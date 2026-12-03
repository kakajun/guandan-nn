<script setup lang="ts">
import { computed } from 'vue';
import type { Card } from '../types';
import { isRedCard, rankLabel, suitSymbol } from '../lib/utils';

const props = defineProps<{
  card: Card;
  isSelected?: boolean;
  size?: 'small' | 'normal' | 'large' | 'played';
  isHidden?: boolean;
  /** 当前级牌，用于高亮 */
  level?: string;
}>();

const emit = defineEmits<{ (e: 'click'): void }>();

const sizeHeight = computed(() => {
  switch (props.size) {
    case 'small': return 'var(--card-h-small)';
    case 'played': return 'var(--card-h-played)';
    case 'large': return 'var(--card-h-large)';
    default: return 'var(--card-h-normal)';
  }
});

const isJoker = computed(() => props.card.rank === 'B' || props.card.rank === 'R');
const isLevel = computed(() => !!props.level && props.card.rank === props.level);
const isWild = computed(() => isLevel.value && props.card.suit === 'H');
const red = computed(() => isRedCard(props.card));
const symbol = computed(() => suitSymbol(props.card.suit));
const label = computed(() => rankLabel(props.card.rank));

const handleClick = () => {
  if (!props.isHidden) emit('click');
};
</script>

<template>
  <div
    class="relative shrink-0 select-none transition-transform duration-200"
    :class="[
      isHidden ? '' : 'cursor-pointer hover:-translate-y-2',
      isSelected ? '-translate-y-6' : '',
    ]"
    :style="{ height: sizeHeight, aspectRatio: '116 / 159' }"
    @click="handleClick"
  >
    <div
      v-if="isHidden"
      class="w-full h-full rounded-[7px] border border-white/80 bg-gradient-to-br from-[#2d5f9e] to-[#102a52] shadow-md overflow-hidden"
    >
      <div
        class="m-[3px] rounded-[4px] border border-white/30 h-[calc(100%-6px)]"
        style="background-image: repeating-linear-gradient(45deg, rgba(255,255,255,0.22) 0 2px, transparent 2px 7px);"
      ></div>
    </div>

    <div
      v-else
      class="w-full h-full rounded-[7px] border bg-white shadow-md overflow-hidden flex flex-col justify-between px-[7%] py-[5%]"
      :class="[
        red ? 'border-rose-300 text-rose-600' : 'border-slate-300 text-slate-800',
        isLevel ? 'ring-2 ring-amber-400' : '',
        isSelected ? 'shadow-yellow-300' : '',
      ]"
      role="img"
      :aria-label="`${card.suit}${card.rank}`"
    >
      <div class="flex items-start justify-between leading-none">
        <div class="flex flex-col items-center font-black" :class="size === 'played' ? 'text-[13px]' : 'text-[clamp(11px,1.1vw,18px)]'">
          <span>{{ label }}</span>
          <span v-if="!isJoker" class="text-[0.95em]">{{ symbol }}</span>
        </div>
        <span v-if="isWild" class="rounded bg-amber-400 px-1 text-[9px] font-bold text-white">配</span>
        <span v-else-if="isLevel" class="rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-700">级</span>
      </div>

      <div class="flex-1 flex items-center justify-center leading-none">
        <span v-if="isJoker" class="flex flex-col items-center font-black leading-none" :class="size === 'played' ? 'text-[20px]' : 'text-[clamp(18px,2vw,34px)]'">
          <span>{{ card.rank === 'R' ? '大' : '小' }}</span>
          <span>王</span>
        </span>
        <span v-else class="font-black opacity-85" :class="size === 'played' ? 'text-[28px]' : 'text-[clamp(24px,3vw,52px)]'">
          {{ symbol }}
        </span>
      </div>

      <div
        class="self-end rotate-180 leading-none font-black"
        :class="size === 'played' ? 'text-[13px]' : 'text-[clamp(11px,1.1vw,18px)]'"
      >
        {{ label }}<span v-if="!isJoker"> {{ symbol }}</span>
      </div>
    </div>
  </div>
</template>
