<script setup lang="ts">
import { ref } from 'vue'
import { useAdmin } from '../composables/useApi'

const props = defineProps<{
  modelValue: string | undefined
  category: 'member' | 'news' | 'course' | 'photo-album' | 'article'
  label?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; uploading: [value: boolean] }>()

const { uploadImage } = useAdmin()
const uploading = ref(false)
const error = ref('')

const onFile = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  error.value = ''
  uploading.value = true
  emit('uploading', true)
  try {
    emit('update:modelValue', await uploadImage(props.category, file))
  } catch (e: any) {
    error.value = e.message || '上傳失敗'
  } finally {
    uploading.value = false
    emit('uploading', false)
    input.value = ''
  }
}
</script>

<template>
  <div>
    <label class="form-label">{{ label || '圖片' }}</label>
    <div v-if="modelValue" class="mb-2">
      <img :src="modelValue" alt="預覽" class="img-thumbnail" style="max-height: 120px" />
    </div>
    <div class="d-flex gap-2 align-items-center">
      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" class="form-control" :disabled="uploading" @change="onFile" />
      <button v-if="modelValue" type="button" class="btn btn-outline-secondary text-nowrap" @click="emit('update:modelValue', '')">移除</button>
    </div>
    <div v-if="uploading" class="form-text">上傳中...</div>
    <div v-if="error" class="text-danger small mt-1">{{ error }}</div>
  </div>
</template>
