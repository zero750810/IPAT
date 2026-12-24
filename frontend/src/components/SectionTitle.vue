<script setup lang="ts">
// 區塊標題：英文小字（可省略）加中文大標，公開頁面共用
defineProps<{
  title: string
  eyebrow?: string
}>()
</script>

<template>
  <div class="sec-head">
    <div v-if="eyebrow" class="eyebrow">{{ eyebrow }}</div>
    <h2 class="sec-title">{{ title }}</h2>
  </div>
</template>
