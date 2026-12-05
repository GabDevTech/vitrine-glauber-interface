<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import ManagementBrand from './ManagementBrand.vue'
import { useManagementTheme } from '../../stores/theme'
import { useManagementSession } from '../../stores/session'
defineProps({ menuOpen: Boolean })
defineEmits(['menu', 'logout'])
const theme = useManagementTheme()
const session = useManagementSession()
const router = useRouter()
const search = ref('')
const roleLabels = {
  admin: 'Admin',
  coadmin: 'Co-admin',
  moderator: 'Moderador',
  editor: 'Editor',
}
const initials = computed(() => {
  const source = (session.user?.realName || session.user?.username || 'VG').trim()
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2)
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  return source.slice(0, 2).toUpperCase() || 'VG'
})
const rolesDisplay = computed(() =>
  (session.user?.roles || []).map((role) => roleLabels[role] || role).join(', '),
)
function findProducts() {
  router.push({
    path: '/gestao/produtos',
    query: search.value.trim() ? { busca: search.value.trim() } : {},
  })
}
</script>
<template>
  <q-header class="management-header">
    <q-toolbar class="management-toolbar">
      <q-btn
        class="mobile-menu-trigger"
        flat
        round
        icon="menu"
        aria-label="Abrir navegação da gestão"
        aria-controls="management-navigation"
        :aria-expanded="menuOpen"
        @click="$emit('menu')"
      />
      <ManagementBrand class="toolbar-brand" />
      <form class="toolbar-search" role="search" @submit.prevent="findProducts">
        <q-input
          v-model="search"
          dense
          borderless
          label="Encontrar produtos"
          name="busca-topo"
          autocomplete="off"
        >
          <template #prepend><q-icon name="search" aria-hidden="true" /></template>
          <template #append
            ><q-btn
              flat
              round
              dense
              type="button"
              @click="findProducts"
              icon="arrow_forward"
              aria-label="Buscar no catálogo de produtos"
          /></template>
        </q-input>
      </form>
      <q-space />
      <q-btn
        flat
        round
        :icon="theme.isDark ? 'light_mode' : 'dark_mode'"
        :aria-label="theme.isDark ? 'Ativar tema claro' : 'Ativar tema escuro'"
        @click="theme.toggle"
      />
      <q-btn flat no-caps class="toolbar-profile" aria-label="Menu da conta">
        <span class="profile-avatar" aria-hidden="true">
          <img
            v-if="session.user?.avatarUrl"
            :src="session.user.avatarUrl"
            alt=""
            width="38"
            height="38"
          />
          <template v-else>{{ initials }}</template>
        </span>
        <span class="toolbar-profile-copy">
          {{ session.user?.username }}
          <small>{{ rolesDisplay }}</small>
        </span>
        <q-icon name="expand_more" size="18px" class="q-ml-xs" aria-hidden="true" />
        <q-menu anchor="bottom right" self="top right">
          <q-list dense style="min-width: 190px">
            <q-item v-close-popup clickable to="/gestao/perfil">
              <q-item-section avatar style="min-width: 32px">
                <q-icon name="account_circle" size="18px" />
              </q-item-section>
              <q-item-section>Meu perfil</q-item-section>
            </q-item>
            <q-separator />
            <q-item
              v-close-popup
              clickable
              class="text-negative"
              @click="$emit('logout')"
            >
              <q-item-section avatar style="min-width: 32px">
                <q-icon name="logout" size="18px" />
              </q-item-section>
              <q-item-section>Sair da conta</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
      </q-btn>
    </q-toolbar>
  </q-header>
</template>
