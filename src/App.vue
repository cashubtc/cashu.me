<template>
  <router-view v-slot="{ Component }">
    <transition name="layout-fade" mode="out-in">
      <component :is="Component" />
    </transition>
  </router-view>
</template>

<script lang="ts">
import { defineComponent } from "vue";

export default defineComponent({
  name: "App",
  beforeUnmount() {
    const pinia = this.$pinia;
    void import("src/stores/nostr").then(({ useNostrStore }) => {
      useNostrStore(pinia).stopPaymentRequestListener();
    });
    void import("src/stores/nwc").then(({ useNWCStore }) => {
      useNWCStore(pinia).unsubscribeNWC();
    });
  },
  mounted() {
    const splash = document.getElementById("app-splash");
    if (!splash) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        splash.classList.add("app-splash-fade");
        window.setTimeout(() => splash.remove(), 500);
      });
    });
  },
});
</script>

<style>
.layout-fade-enter-active,
.layout-fade-leave-active {
  transition: opacity 0.15s ease;
}

.layout-fade-enter-from,
.layout-fade-leave-to {
  opacity: 0;
}
</style>
