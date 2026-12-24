<script setup lang="ts">
// 內頁最上方的深藍標題帶（首頁以外的公開頁面共用）
defineProps<{
  title: string
  eyebrow?: string
  lead?: string
}>()
</script>

<template>
  <section class="page-hero">
    <div class="container">
      <div v-if="eyebrow" class="eyebrow eyebrow-light">{{ eyebrow }}</div>
      <h1 class="page-hero-title">{{ title }}</h1>
      <p v-if="lead" class="page-hero-lead">{{ lead }}</p>
    </div>
  </section>
</template>
