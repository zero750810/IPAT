<script setup lang="ts">
import { ref } from 'vue'
import { useAdmin } from '../../composables/useApi'

const { create } = useAdmin()

const MIN_LENGTH = 8
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const error = ref('')
const done = ref(false)
const loading = ref(false)

const handleSubmit = async () => {
  error.value = ''
  done.value = false
  if (newPassword.value.length < MIN_LENGTH) {
    error.value = `新密碼至少 ${MIN_LENGTH} 字元`
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    error.value = '兩次輸入的新密碼不一樣'
    return
  }
  loading.value = true
  try {
    const { token } = await create('password', { current_password: currentPassword.value, new_password: newPassword.value } as never) as unknown as { token?: string }
    // 改密碼後舊登入全部失效，換成後端給的新登入，這台不用重登
    if (token) localStorage.setItem('admin_token', token)
    done.value = true
    currentPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
  } catch (e: any) {
    error.value = e.message || '變更失敗，請稍後再試'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div>
    <h2 class="mb-4">變更密碼</h2>
    <div class="card" style="max-width: 420px">
      <div class="card-body">
        <div v-if="error" class="alert alert-danger">{{ error }}</div>
        <div v-if="done" class="alert alert-success">密碼已變更</div>
        <form @submit.prevent="handleSubmit">
          <div class="mb-3">
            <label class="form-label">舊密碼</label>
            <input v-model="currentPassword" type="password" class="form-control" autocomplete="current-password" required />
          </div>
          <div class="mb-3">
            <label class="form-label">新密碼</label>
            <input v-model="newPassword" type="password" class="form-control" autocomplete="new-password" required />
          </div>
          <div class="mb-3">
            <label class="form-label">再輸入一次新密碼</label>
            <input v-model="confirmPassword" type="password" class="form-control" autocomplete="new-password" required />
          </div>
          <button type="submit" class="btn btn-primary" :disabled="loading">
            {{ loading ? '處理中...' : '變更密碼' }}
          </button>
        </form>
      </div>
    </div>
  </div>
</template>
