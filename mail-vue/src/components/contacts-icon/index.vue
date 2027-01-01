<template>
  <svg class="contacts-icon" :width="size" :height="size" viewBox="0 0 24 24" fill="none"
       xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <!-- 通讯录外框 -->
    <path d="M5 2.5h14a1 1 0 0 1 1 1v17a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-17a1 1 0 0 1 1-1Z"
          stroke="currentColor" stroke-width="1.6"/>
    <!-- 左侧装订环 -->
    <rect x="2" y="5" width="2" height="2.6" rx="0.4" fill="currentColor"/>
    <rect x="2" y="10.7" width="2" height="2.6" rx="0.4" fill="currentColor"/>
    <rect x="2" y="16.4" width="2" height="2.6" rx="0.4" fill="currentColor"/>
    <!-- 苦力怕像素脸 -->
    <rect x="8" y="5.5" width="2.4" height="2.4" fill="currentColor"/>
    <rect x="13.6" y="5.5" width="2.4" height="2.4" fill="currentColor"/>
    <path d="M8 9.6h8v3h-1.6v2.1h-1.6v-2.1h-1.6v2.1H9.6v-2.1H8v-3Z" fill="currentColor"/>
    <!-- 联系人条目 -->
    <rect x="7.8" y="16.2" width="8.4" height="1.3" rx="0.3" fill="currentColor"/>
    <rect x="7.8" y="18.7" width="5.4" height="1.3" rx="0.3" fill="currentColor"/>
  </svg>
</template>

<script setup>
defineProps({
  size: {
    type: [Number, String],
    default: 20
  }
})
</script>

<style scoped>
.contacts-icon {
  display: block;
  flex-shrink: 0;
}
</style>
