<script setup lang="ts">
import { CONTACT_EMAIL } from '../../../shared/association'
</script>

<template>
  <footer class="site-footer">
    <div class="container">
      <div class="site-footer-in">
        <div class="site-footer-brand">
          <img src="/img/logo-150x150.jpeg" alt="IPAT Logo" width="72" height="72" class="site-footer-logo">
          <div>
            <div class="site-footer-en">International Play Association Taiwan Branch</div>
            <div class="site-footer-name">國際遊戲協會台灣分會</div>
          </div>
        </div>
        <div class="site-footer-contact">
          <h2 class="site-footer-h">聯絡資訊</h2>
          <p class="mb-1">
            <i class="bi bi-geo-alt-fill me-2" aria-hidden="true"></i>116台北市文山區景福街3巷21號
          </p>
          <p class="mb-0">
            <i class="bi bi-envelope-fill me-2" aria-hidden="true"></i>
            <a :href="`mailto:${CONTACT_EMAIL}`">{{ CONTACT_EMAIL }}</a>
          </p>
        </div>
        <div>
          <h2 class="site-footer-h">社群媒體</h2>
          <div class="site-footer-social">
          <a href="https://www.facebook.com/IPAT-International-Play-Association-Taiwan-Branch-106772071551600" target="_blank" rel="noopener noreferrer" aria-label="Facebook">
            <i class="bi bi-facebook" aria-hidden="true"></i>
          </a>
          <a href="https://line.me/R/ti/g/QErEEYyMhK" target="_blank" rel="noopener noreferrer" aria-label="LINE">
            <i class="bi bi-line" aria-hidden="true"></i>
          </a>
          <a href="https://twitter.com/ipataiwan1" target="_blank" rel="noopener noreferrer" aria-label="X（Twitter）">
            <i class="bi bi-twitter-x" aria-hidden="true"></i>
          </a>
          <a href="https://www.instagram.com/ipataiwan/" target="_blank" rel="noopener noreferrer" aria-label="Instagram">
            <i class="bi bi-instagram" aria-hidden="true"></i>
          </a>
          <RouterLink to="/admin" class="site-footer-admin" aria-label="後台">
            <i class="bi bi-gear" aria-hidden="true"></i>
          </RouterLink>
          </div>
        </div>
      </div>
      <p class="site-footer-copy">&copy; Copyright 2025. 網頁設計 By Zero.Lin</p>
    </div>
  </footer>
</template>
