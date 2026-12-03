<template>
  <div>
    <!-- 聯絡我們 -->
    <section class="py-5">
      <div class="container">
        <SectionTitle title="聯絡我們" />
        <div class="row mt-4">
          <div class="col-md-6 mb-4">
            <iframe
              src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3616.0419704588435!2d121.53707637564005!3d24.99868977783928!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3442aa02e180f64b%3A0xa88c3a7435352ccc!2zMTE25Y-w5YyX5biC5paH5bGx5Y2A5pmv56aP6KGXM-W3tzIx6Jmf!5e0!3m2!1szh-TW!2stw!4v1748835678828!5m2!1szh-TW!2stw"
              width="100%"
              height="400"
              style="border: 0"
              allowfullscreen
              loading="lazy"
              referrerpolicy="no-referrer-when-downgrade"
            ></iframe>
          </div>
          <div class="col-md-6">
            <h5>國際遊戲協會臺灣分會</h5>
            <p class="mb-2">
              <i class="bi bi-geo-alt me-2"></i>116台北市文山區景福街3巷21號
            </p>
            <p class="mb-2">
              <i class="bi bi-envelope me-2"></i>
              <a :href="`mailto:${CONTACT_EMAIL}`">{{ CONTACT_EMAIL }}</a>
            </p>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import SectionTitle from '../components/SectionTitle.vue'
import { CONTACT_EMAIL } from '../../../shared/association'
</script>
