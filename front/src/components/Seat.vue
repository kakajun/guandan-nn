<script setup lang="ts">
import { computed } from 'vue';
import type { Card, Player } from '../types';
import CardView from './Card.vue';
import BotAvatar from './BotAvatar.vue';

interface AvatarConfig {
  name: string;
  src: string;
  poster?: string;
  fallback: string;
}

const props = defineProps<{
  player?: Player;
  avatar: AvatarConfig;
  label: string;
  played: Card[] | null;
  level: string;
  compact?: boolean;
  mirror?: boolean;
  center?: boolean;
  mood?: 'neutral' | 'smile' | 'sad' | 'angry' | 'shy';
  /** 炸弹等震动事件计数，传进去播一次受惊动作 */
  startle?: number;
}>();

const count = computed(() => props.player?.cardsCount ?? 0);
const backCards = computed(() => Array.from({ length: Math.min(count.value, 27) }, (_, i) => i + 1));
const backWidth = computed(() => (props.compact ? 26 : props.center ? 34 : 42));
const backHeight = computed(() => (props.compact ? 36 : props.center ? 48 : 58));
const backStep = computed(() => (props.compact ? 5 : 7));
const avatarHeight = computed(() => (props.compact ? 74 : props.center ? 130 : 170));
</script>

<template>
  <div class="relative flex flex-col items-center shrink-0" :style="{ maxWidth: compact ? '110px' : '200px' }">
    <div class="flex items-start" :class="[compact ? 'gap-1' : 'gap-2', mirror ? 'flex-row-reverse' : '']">
      <div class="flex flex-col items-center shrink-0">
        <BotAvatar
          :name="avatar.name"
          :src="avatar.src"
          :poster="avatar.poster"
          :fallback="avatar.fallback"
          :height="avatarHeight"
          :is-turn="!!player?.isTurn"
          :mood="mood"
          :startle="startle"
        />
        <div
          class="rounded-full bg-black/45 text-white font-bold whitespace-nowrap"
          :class="compact ? 'px-2 text-[11px] leading-4' : 'px-3 text-sm leading-6'"
        >
          {{ label }}
        </div>
        <div
          v-if="player?.isTurn"
          class="text-yellow-300 font-bold animate-pulse whitespace-nowrap"
          :class="compact ? 'text-[11px]' : 'text-xs'"
        >
          思考中…
        </div>
      </div>

      <div class="flex flex-col items-center">
        <div class="relative" :style="{ width: `${backWidth}px`, height: `${backHeight + Math.max(0, count - 1) * backStep}px` }">
          <div
            v-for="i in backCards"
            :key="i"
            class="absolute left-0 rounded-[3px] border border-white/75 bg-gradient-to-br from-[#33639f] to-[#17335f] shadow"
            :style="{
              top: `${(i - 1) * backStep}px`,
              width: `${backWidth}px`,
              height: `${backHeight}px`,
            }"
          >
            <div
              class="absolute inset-[2px] rounded-[2px] border border-white/30"
              style="background-image: repeating-linear-gradient(45deg, rgba(255,255,255,0.2) 0 2px, transparent 2px 6px);"
            ></div>
          </div>
        </div>
        <div class="text-white/85 whitespace-nowrap" :class="compact ? 'text-[11px]' : 'text-xs'">
          剩 {{ count }} 张 · {{ player?.level ?? '2' }}
        </div>
      </div>
    </div>

    <div v-if="played?.length" class="flex flex-wrap justify-center gap-0.5 mt-1 max-w-full">
      <CardView
        v-for="card in played"
        :key="card.uid"
        :card="card"
        size="played"
        :level="level"
      />
    </div>
  </div>
</template>
