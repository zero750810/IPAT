<template>
  <div>
    <PageHero title="關於我們" eyebrow="ABOUT" />

    <!-- 關於我們 -->
    <section class="sec">
      <div class="container">
        <div class="row g-4 g-lg-5 align-items-start">
          <div class="col-lg-5">
            <img src="/img/about.jpg" class="img-fluid" alt="孩子與大人一起玩積木" />
          </div>
          <div class="col-lg-7">
            <p class="lead-serif">本會為國際遊戲協會在台灣成立的分會，為認同國際遊戲協會之宗旨，在台依法設立、非以營利為目的之社會團體。</p>
            <p>我們的宗旨在促進兒童與家庭各年齡層的健康與教育福祉，以及依照聯合國兒童人權公約致力於保障所有兒童的遊戲權利。</p>
            <p class="mb-0">增強人際互動功能，開展閒暇時間利用和遊戲學習方案，並著力於改善與提供遊戲環境、發展遊具、玩物與遊戲空間，國際遊戲協會台灣分會提供一個國際論壇平台，促進所有兒童、青年直至銀髮樂齡者之遊戲權利與機會。</p>
          </div>
        </div>
      </div>
    </section>

    <!-- 本會組織 -->
    <section class="sec sec-soft">
      <div class="container">
        <SectionTitle title="本會組織" eyebrow="ORGANIZATION" />
        <div class="row g-4 g-lg-5 align-items-center mt-0">
          <div class="col-lg-6">
            <img
              src="/img/Organizational.jpg"
              class="img-fluid"
              alt="組織架構"
            />
          </div>
          <div class="col-lg-6">
            <dl class="org-list">
              <div><dt>理事長</dt><dd>吳煌榮</dd></div>
              <div><dt>副理事長</dt><dd>王偵權、張宇文、廖惠君</dd></div>
              <div><dt>常務理事</dt><dd>張世宗、吳煌榮、張宇文</dd></div>
              <div><dt>常務監事</dt><dd>蔡延治</dd></div>
              <div><dt>理事</dt><dd>陳淑芳、洪新富、林三元、梁國棟</dd></div>
              <div><dt>監事</dt><dd>林士真、莊琬琦</dd></div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import SectionTitle from '../components/SectionTitle.vue'
import PageHero from '../components/PageHero.vue'
</script>
