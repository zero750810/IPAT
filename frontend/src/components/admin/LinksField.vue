<script setup lang="ts">
import { ref, watch } from 'vue'
import { parseLinkRows, encodeLinkRows, linkRowError, type LinkRow } from '../../utils/links'

// v-model 是存檔用的 JSON 字串（與資料庫、前台 parseUrls 同格式）
const props = defineProps<{ modelValue: string | undefined }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const rows = ref<LinkRow[]>(parseLinkRows(props.modelValue))
let lastEmitted = encodeLinkRows(rows.value)

// 父層換了一筆資料（開另一筆編輯）才重讀；自己輸出的值不重讀，避免打字時列被洗掉
watch(() => props.modelValue, (value) => {
  if ((value || '[]') === lastEmitted) return
  rows.value = parseLinkRows(value)
  lastEmitted = encodeLinkRows(rows.value)
})

const push = () => {
  lastEmitted = encodeLinkRows(rows.value)
  emit('update:modelValue', lastEmitted)
}
const add = () => { rows.value.push({ text: '', link: '' }) }
const removeRow = (index: number) => {
  rows.value.splice(index, 1)
  push()
}
</script>

<template>
  <div>
    <label class="form-label">相關連結</label>
    <div v-for="(row, index) in rows" :key="index" class="mb-2">
      <div class="input-group">
        <input
          v-model="row.text"
          type="text"
          class="form-control"
          placeholder="文字"
          aria-label="連結文字"
          @input="push"
        />
        <input
          v-model="row.link"
          type="url"
          :class="['form-control', { 'is-invalid': linkRowError(row) }]"
          placeholder="https://"
          aria-label="連結網址"
          style="flex: 2"
          @input="push"
        />
        <button type="button" class="btn btn-outline-danger" @click="removeRow(index)">刪除</button>
      </div>
      <div v-if="linkRowError(row)" class="text-danger small">{{ linkRowError(row) }}</div>
    </div>
    <button type="button" class="btn btn-sm btn-outline-secondary" @click="add">新增連結</button>
  </div>
</template>
