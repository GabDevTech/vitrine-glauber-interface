<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useManagementCatalog } from '../stores/catalog'
import { SESSION_SYNC_KEY, useManagementSession } from '../stores/session'
import ManagementSidebar from '../components/layout/ManagementSidebar.vue'
import ManagementTopbar from '../components/layout/ManagementTopbar.vue'
import ManagementMobileNav from '../components/layout/ManagementMobileNav.vue'
const drawerOpen = ref(false)
const catalog = useManagementCatalog()
const session = useManagementSession()
const route = useRoute()
const router = useRouter()
const quasar = useQuasar()
onMounted(() => catalog.load())

async function syncSessionAcrossTabs() {
  const previousId = session.user?.id
  try {
    await session.initialize({ force: true })
  } catch {
    // Sessão inválida ou API indisponível: tratado abaixo por session.active.
  }
  if (!session.active) {
    catalog.clear()
    router.replace('/gestao/login')
    return
  }
  if (previousId && String(session.user?.id) !== String(previousId)) {
    catalog.clear()
    catalog.load({ force: true })
    const roles = session.user?.roles || []
    if (
      route.meta.requiresAdmin &&
      !roles.includes('coadmin') &&
      !roles.includes('admin')
    )
      router.replace('/gestao/painel')
  }
}

function handleStorage(event) {
  if (event.key === SESSION_SYNC_KEY) syncSessionAcrossTabs()
}

function handleVisibilityChange() {
  if (document.visibilityState === 'visible') syncSessionAcrossTabs()
}

onMounted(() => {
  window.addEventListener('storage', handleStorage)
  window.addEventListener('focus', syncSessionAcrossTabs)
  document.addEventListener('visibilitychange', handleVisibilityChange)
})

onBeforeUnmount(() => {
  window.removeEventListener('storage', handleStorage)
  window.removeEventListener('focus', syncSessionAcrossTabs)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
function closeMobileMenu() {
  if (quasar.screen.width < 1024) drawerOpen.value = false
}
watch(() => route.path, closeMobileMenu)
watch(
  () => quasar.screen.width < 1024,
  (isMobile) => {
    if (isMobile) drawerOpen.value = false
  },
  { immediate: true },
)
async function logout() {
  try {
    await session.leave()
  } catch {
    // Clear the local UI even if the API is temporarily unreachable.
  } finally {
    router.replace('/gestao/login')
  }
}
</script>
<template>
  <q-layout view="lHh Lpr lFf" class="management-shell">
    <a class="skip-link" href="#management-content">Pular para o conteúdo</a>
    <ManagementTopbar
      :menu-open="drawerOpen"
      @menu="drawerOpen = !drawerOpen"
      @logout="logout"
    />
    <q-drawer
      id="management-navigation"
      v-model="drawerOpen"
      show-if-above
      :breakpoint="1023"
      :width="248"
      bordered
      class="management-drawer"
      ><ManagementSidebar @navigate="closeMobileMenu"
    /></q-drawer>
    <q-page-container>
      <main id="management-content" tabindex="-1">
        <router-view v-slot="{ Component, route: current }"
          ><Transition name="management-route" mode="out-in"
            ><div :key="current.path"><component :is="Component" /></div></Transition
        ></router-view>
      </main>
    </q-page-container>
    <ManagementMobileNav />
  </q-layout>
</template>
