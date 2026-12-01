<script setup lang="ts">
const router = useRouter()
const { t } = useI18n()
useHead({
  title: () => t('not-found'),
})
</script>

<template>
  <main class="min-h-screen flex flex-col items-center justify-center gap-5 bg-page px-6 text-center text-main">
    <div class="h-20 w-20 flex items-center justify-center rounded-3xl bg-primary/10 text-primary shadow-inner">
      <div i-carbon-warning class="h-9 w-9" />
    </div>
    <RouterView />
    <button
      class="rounded-xl from-primary to-hover bg-gradient-to-r px-6 py-2.5 text-sm text-text font-medium shadow-lg shadow-primary/20 transition-all hover:-translate-y-0.5"
      @click="router.back()"
    >
      {{ t('button.back') }}
    </button>
  </main>
</template>
