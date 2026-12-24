<template>
  <div>
    <PageHero title="聯絡我們" eyebrow="CONTACT" />

    <section class="sec">
      <div class="container">
        <div class="row g-4 g-lg-5">
          <div class="col-md-6">
            <iframe
              title="協會位置地圖"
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
            <h2 class="lead-serif">國際遊戲協會臺灣分會</h2>
            <dl class="org-list">
              <div><dt>地址</dt><dd>116台北市文山區景福街3巷21號</dd></div>
              <div><dt>Email</dt><dd><a :href="`mailto:${CONTACT_EMAIL}`">{{ CONTACT_EMAIL }}</a></dd></div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import PageHero from '../components/PageHero.vue'
import { CONTACT_EMAIL } from '../../../shared/association'
</script>
