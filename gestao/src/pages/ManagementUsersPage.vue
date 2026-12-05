<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useQuasar } from 'quasar'
import { managementApi } from '../services/managementApi'
import { useManagementSession } from '../stores/session'
import PageHeading from '../components/shared/PageHeading.vue'

const session = useManagementSession()
const quasar = useQuasar()

const users = ref([])
const loading = ref(false)
const search = ref('')
const statusFilter = ref('all')

const createDialogOpen = ref(false)
const creating = ref(false)
const createForm = ref({
  realName: '',
  email: '',
  roles: ['editor'],
})

const rolesDialogOpen = ref(false)
const savingRoles = ref(false)
const editingUser = ref(null)
const editingRoles = ref([])

const linkDialogOpen = ref(false)
const generatedLink = ref('')
const generatedLinkTitle = ref('Link de convite gerado')
const generatedLinkMode = ref('invitation')

const removeDialogOpen = ref(false)
const removing = ref(false)
const removingUser = ref(null)

const busyUserId = ref(null)

const statusOptions = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Ativas' },
  { value: 'pending_invitation', label: 'Convite pendente' },
  { value: 'blocked', label: 'Bloqueadas' },
  { value: 'invitation_expired', label: 'Convite expirado' },
  { value: 'removed', label: 'Removidas' },
]

const roleOptions = [
  {
    value: 'editor',
    label: 'Editor',
    shortLabel: 'Editor',
    description: 'Cria e atualiza rascunhos de boxes e produtos.',
  },
  {
    value: 'moderator',
    label: 'Moderador',
    shortLabel: 'Moderador',
    description: 'Revisa, aprova, devolve e publica conteúdos.',
  },
  {
    value: 'coadmin',
    label: 'Co-admin',
    shortLabel: 'Co-admin',
    description: 'Gerencia contas de Editor e Moderador, categorias e todo o catálogo.',
  },
]

const isMainAdmin = computed(() => (session.user?.roles || []).includes('admin'))

const availableRoleOptions = computed(() =>
  roleOptions.filter((role) => role.value !== 'coadmin' || isMainAdmin.value),
)

const statusLabels = {
  active: 'Ativa',
  pending_invitation: 'Convite pendente',
  blocked: 'Bloqueada',
  invitation_expired: 'Convite expirado',
  removed: 'Removida',
}

const presenceLabels = {
  online: '● Online agora',
  idle: '● Ausente',
  away: '● Ausente',
  offline: '○ Offline',
}

const statusCounts = computed(() => {
  const counts = {
    all: 0,
    active: 0,
    pending_invitation: 0,
    blocked: 0,
    invitation_expired: 0,
    removed: 0,
  }
  for (const item of users.value) {
    if (item.status !== 'removed') counts.all += 1
    if (counts[item.status] !== undefined) counts[item.status] += 1
  }
  return counts
})

const filteredUsers = computed(() => {
  const query = search.value.trim().toLowerCase()
  return users.value.filter((item) => {
    if (statusFilter.value === 'all') {
      if (item.status === 'removed') return false
    } else if (item.status !== statusFilter.value) {
      return false
    }

    if (!query) return true

    const realName = String(item.realName || item.name || '').toLowerCase()
    const email = String(item.email || '').toLowerCase()
    const username = String(item.username || '').toLowerCase()
    return realName.includes(query) || email.includes(query) || username.includes(query)
  })
})

function isCurrentUser(user) {
  return String(user.id) === String(session.user?.id)
}

function statusPillClass(status) {
  if (status === 'active') return 'is-published'
  if (status === 'pending_invitation') return 'is-pending'
  if (status === 'invitation_expired') return 'is-expired'
  if (status === 'blocked' || status === 'removed') return 'is-inactive'
  return 'is-inactive'
}

function presenceKey(user) {
  if (isCurrentUser(user)) return 'online'
  const raw =
    (typeof user.presence === 'object' ? user.presence?.status : user.presence) ||
    user.presenceStatus ||
    'offline'
  if (raw === 'online' || raw === 'idle' || raw === 'away') return raw
  return 'offline'
}

function canManageUser(user) {
  if (isCurrentUser(user)) return false
  const targetRoles = user.roles || []
  if (targetRoles.includes('admin')) return false
  if (isMainAdmin.value) return true
  return !targetRoles.includes('coadmin')
}

function roleLabel(role) {
  if (role === 'admin') return 'Admin'
  if (role === 'coadmin') return 'Co-admin'
  if (role === 'moderator') return 'Moderador'
  return 'Editor'
}

function userInitials(user) {
  const source = (user?.realName || user?.name || user?.username || 'VG').trim()
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2)
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  return source.slice(0, 2).toUpperCase() || 'VG'
}

function toggleRoleInList(list, role) {
  list.splice(0, list.length, role)
}

async function loadUsers() {
  loading.value = true
  try {
    const response = await managementApi.listUsers()
    users.value = Array.isArray(response?.data) ? response.data : []
  } catch (failure) {
    quasar.notify({
      type: 'negative',
      message: failure.message || 'Não foi possível carregar as contas.',
    })
  } finally {
    loading.value = false
  }
}

async function refreshUsersSilently() {
  try {
    const response = await managementApi.listUsers()
    if (Array.isArray(response?.data)) {
      users.value = response.data
    }
  } catch {
    // Falha transitória de rede ignorada na atualização silenciosa.
  }
}

function upsertUserInList(updated) {
  if (!updated || updated.id === undefined) return
  const index = users.value.findIndex((item) => String(item.id) === String(updated.id))
  if (index >= 0) {
    users.value.splice(index, 1, updated)
  } else {
    users.value.unshift(updated)
  }
}

function openCreateDialog() {
  createForm.value = {
    realName: '',
    email: '',
    roles: ['editor'],
  }
  createDialogOpen.value = true
}

function showGeneratedLink(url, title = 'Link de convite gerado', mode = 'invitation') {
  if (!url) return
  generatedLink.value = url
  generatedLinkTitle.value = title
  generatedLinkMode.value = mode
  linkDialogOpen.value = true
}

async function submitCreateUser() {
  if (creating.value) return
  const realName = createForm.value.realName.trim()
  const email = createForm.value.email.trim()
  const roles = [...createForm.value.roles]

  if (!realName || !email || !roles.length) {
    quasar.notify({
      type: 'negative',
      message: 'Preencha o nome real completo, e-mail e ao menos um papel.',
    })
    return
  }

  creating.value = true
  try {
    const response = await managementApi.createUser({ realName, email, roles })
    const createdUser = response?.data?.user
    const invitationUrl = response?.data?.invitationUrl
    if (createdUser) {
      upsertUserInList(createdUser)
    } else {
      await loadUsers()
    }
    createDialogOpen.value = false
    quasar.notify({
      type: 'positive',
      message: 'Conta criada e convite gerado.',
    })
    showGeneratedLink(invitationUrl, 'Link de convite gerado')
  } catch (failure) {
    quasar.notify({
      type: 'negative',
      message: failure.message || 'Não foi possível criar a conta.',
    })
  } finally {
    creating.value = false
  }
}

function openRolesDialog(user) {
  editingUser.value = user
  const currentRoles = Array.isArray(user.roles) ? user.roles : []
  const highestRole = ['admin', 'moderator', 'editor'].find((role) =>
    currentRoles.includes(role),
  )
  editingRoles.value = [highestRole || 'editor']
  rolesDialogOpen.value = true
}

async function submitUpdateRoles() {
  if (savingRoles.value || !editingUser.value) return
  if (!editingRoles.value.length) {
    quasar.notify({
      type: 'negative',
      message: 'Selecione ao menos um papel.',
    })
    return
  }
  savingRoles.value = true
  try {
    const response = await managementApi.updateUserRoles(
      editingUser.value.id,
      editingRoles.value,
    )
    if (response?.data) {
      upsertUserInList(response.data)
    } else {
      await loadUsers()
    }
    rolesDialogOpen.value = false
    quasar.notify({
      type: 'positive',
      message: 'Papéis atualizados.',
    })
  } catch (failure) {
    quasar.notify({
      type: 'negative',
      message: failure.message || 'Não foi possível atualizar os papéis.',
    })
  } finally {
    savingRoles.value = false
  }
}

async function handleResendInvitation(user) {
  busyUserId.value = user.id
  try {
    const response = await managementApi.resendUserInvitation(user.id)
    if (response?.data?.user) {
      upsertUserInList(response.data.user)
    } else {
      await loadUsers()
    }
    quasar.notify({
      type: 'positive',
      message: 'Novo link de convite gerado.',
    })
    showGeneratedLink(response?.data?.invitationUrl, 'Link de convite gerado')
  } catch (failure) {
    quasar.notify({
      type: 'negative',
      message: failure.message || 'Não foi possível reenviar o convite.',
    })
  } finally {
    busyUserId.value = null
  }
}

async function handleCancelInvitation(user) {
  busyUserId.value = user.id
  try {
    const response = await managementApi.cancelUserInvitation(user.id)
    if (response?.data) {
      upsertUserInList(response.data)
    } else {
      await loadUsers()
    }
    quasar.notify({
      type: 'positive',
      message: 'Convite cancelado.',
    })
  } catch (failure) {
    quasar.notify({
      type: 'negative',
      message: failure.message || 'Não foi possível cancelar o convite.',
    })
  } finally {
    busyUserId.value = null
  }
}

async function handleResetPassword(user) {
  busyUserId.value = user.id
  try {
    const response = await managementApi.resetUserPassword(user.id)
    if (response?.data?.user) {
      upsertUserInList(response.data.user)
    } else {
      await loadUsers()
    }
    quasar.notify({
      type: 'positive',
      message: 'Redefinição de senha iniciada.',
    })
    showGeneratedLink(
      response?.data?.resetUrl || response?.data?.invitationUrl,
      'Link de redefinição de senha gerado',
      'password_reset',
    )
  } catch (failure) {
    quasar.notify({
      type: 'negative',
      message: failure.message || 'Não foi possível resetar a senha.',
    })
  } finally {
    busyUserId.value = null
  }
}

async function handleToggleBlock(user) {
  if (isCurrentUser(user)) return
  busyUserId.value = user.id
  const isBlocked = user.status === 'blocked'
  try {
    const response = isBlocked
      ? await managementApi.unblockUser(user.id)
      : await managementApi.blockUser(user.id)
    if (response?.data) {
      upsertUserInList(response.data)
    } else {
      await loadUsers()
    }
    quasar.notify({
      type: 'positive',
      message: isBlocked ? 'Conta desbloqueada.' : 'Conta bloqueada.',
    })
  } catch (failure) {
    quasar.notify({
      type: 'negative',
      message: failure.message || 'Não foi possível alterar o bloqueio da conta.',
    })
  } finally {
    busyUserId.value = null
  }
}

function openRemoveDialog(user) {
  if (isCurrentUser(user)) return
  removingUser.value = user
  removeDialogOpen.value = true
}

async function confirmRemoveUser() {
  if (removing.value || !removingUser.value) return
  removing.value = true
  try {
    const response = await managementApi.removeUser(removingUser.value.id)
    if (response?.data?.user) {
      upsertUserInList(response.data.user)
    } else {
      await loadUsers()
    }
    removeDialogOpen.value = false
    quasar.notify({
      type: 'positive',
      message: 'Conta removida.',
    })
  } catch (failure) {
    quasar.notify({
      type: 'negative',
      message: failure.message || 'Não foi possível remover a conta.',
    })
  } finally {
    removing.value = false
  }
}

async function copyInvitationLink() {
  if (!generatedLink.value) return
  try {
    await navigator.clipboard.writeText(generatedLink.value)
    quasar.notify({
      type: 'positive',
      message: 'Link copiado para a área de transferência.',
    })
  } catch {
    quasar.notify({
      type: 'warning',
      message: 'Selecione e copie o link manualmente.',
    })
  }
}

let presenceEventSource = null
let presenceRefreshInterval = null

onMounted(() => {
  loadUsers()
  if (typeof EventSource !== 'undefined') {
    presenceEventSource = new EventSource('/api/v1/management/users/events', {
      withCredentials: true,
    })
    presenceEventSource.addEventListener('presence', () => {
      refreshUsersSilently()
    })
  }
  presenceRefreshInterval = setInterval(() => {
    if (document.visibilityState === 'visible') {
      refreshUsersSilently()
    }
  }, 30000)
})

onBeforeUnmount(() => {
  if (presenceEventSource) {
    presenceEventSource.close()
    presenceEventSource = null
  }
  if (presenceRefreshInterval) {
    clearInterval(presenceRefreshInterval)
    presenceRefreshInterval = null
  }
})
</script>
<template>
  <section class="workspace-page">
    <PageHeading
      title="Equipe"
      description="Gerencie convites, papéis de acesso, bloqueios e presença da equipe na área de gestão."
    >
      <template #actions>
        <q-btn
          color="primary"
          unelevated
          no-caps
          icon="person_add"
          label="Convidar nova conta"
          @click="openCreateDialog"
        />
      </template>
    </PageHeading>

    <div class="users-toolbar">
      <q-input
        v-model="search"
        outlined
        dense
        clearable
        placeholder="Buscar por nome, e-mail ou @"
        aria-label="Buscar contas"
        class="users-search-input"
      >
        <template #prepend>
          <q-icon name="search" />
        </template>
      </q-input>

      <div
        class="users-status-filters"
        role="group"
        aria-label="Filtrar contas por status"
      >
        <button
          v-for="opt in statusOptions"
          :key="opt.value"
          type="button"
          class="status-filter-chip"
          :class="{ 'is-active': statusFilter === opt.value }"
          :aria-pressed="statusFilter === opt.value"
          @click="statusFilter = opt.value"
        >
          <span>{{ opt.label }}</span>
          <span class="status-filter-count">{{ statusCounts[opt.value] ?? 0 }}</span>
        </button>
      </div>
    </div>

    <div class="records-card">
      <table class="records-table">
        <thead>
          <tr>
            <th>Pessoa</th>
            <th>Papéis</th>
            <th>Status e Presença</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="!loading && !filteredUsers.length">
            <td colspan="4" class="users-empty-cell">
              Nenhuma conta encontrada para os filtros selecionados.
            </td>
          </tr>
          <tr v-for="item in filteredUsers" :key="item.id">
            <td>
              <div class="user-person-row">
                <span class="user-list-avatar" aria-hidden="true">
                  <img
                    v-if="item.avatarUrl"
                    :src="item.avatarUrl"
                    alt=""
                    width="40"
                    height="40"
                  />
                  <template v-else>{{ userInitials(item) }}</template>
                </span>
                <div class="user-person-cell">
                  <div class="user-name-line">
                    <strong>{{ item.realName || item.name }}</strong>
                    <span v-if="isCurrentUser(item)" class="self-account-badge">
                      Sua conta
                    </span>
                  </div>
                  <p class="record-subtext">
                    <template v-if="item.username">@{{ item.username }}</template>
                    <template v-else>
                      <em>Aguardando aceite do convite</em>
                    </template>
                  </p>
                  <p class="record-subtext">{{ item.email }}</p>
                </div>
              </div>
            </td>
            <td>
              <div class="user-roles-cell">
                <span
                  v-for="role in item.roles || []"
                  :key="role"
                  class="role-chip"
                  :class="`role-${role}`"
                >
                  {{ roleLabel(role) }}
                </span>
              </div>
            </td>
            <td>
              <div class="user-status-cell">
                <span class="status-pill" :class="statusPillClass(item.status)">
                  {{ statusLabels[item.status] || item.status }}
                </span>
                <span class="presence-line" :class="`presence-${presenceKey(item)}`">
                  {{ presenceLabels[presenceKey(item)] }}
                </span>
              </div>
            </td>
            <td class="record-actions">
              <div
                v-if="item.status !== 'removed' && canManageUser(item)"
                class="record-actions-group"
              >
                <q-btn
                  outline
                  dense
                  no-caps
                  color="primary"
                  padding="5px 12px"
                  label="Papéis"
                  :disable="busyUserId === item.id"
                  @click="openRolesDialog(item)"
                />
                <q-btn
                  flat
                  round
                  dense
                  color="grey-7"
                  icon="more_vert"
                  :disable="busyUserId === item.id"
                  :aria-label="`Mais ações para ${item.realName || item.name}`"
                >
                  <q-menu anchor="bottom right" self="top right">
                    <q-list dense style="min-width: 180px">
                      <template
                        v-if="
                          item.status === 'pending_invitation' ||
                          item.status === 'invitation_expired'
                        "
                      >
                        <q-item
                          v-close-popup
                          clickable
                          @click="handleResendInvitation(item)"
                        >
                          <q-item-section avatar style="min-width: 32px">
                            <q-icon name="send" size="18px" />
                          </q-item-section>
                          <q-item-section>Reenviar convite</q-item-section>
                        </q-item>
                        <q-item
                          v-close-popup
                          clickable
                          @click="handleCancelInvitation(item)"
                        >
                          <q-item-section avatar style="min-width: 32px">
                            <q-icon name="cancel_schedule_send" size="18px" />
                          </q-item-section>
                          <q-item-section>Cancelar convite</q-item-section>
                        </q-item>
                      </template>
                      <q-item
                        v-if="item.status === 'active'"
                        v-close-popup
                        clickable
                        @click="handleResetPassword(item)"
                      >
                        <q-item-section avatar style="min-width: 32px">
                          <q-icon name="lock_reset" size="18px" />
                        </q-item-section>
                        <q-item-section>Resetar senha</q-item-section>
                      </q-item>
                      <q-item
                        v-close-popup
                        clickable
                        :disable="isCurrentUser(item)"
                        @click="handleToggleBlock(item)"
                      >
                        <q-item-section avatar style="min-width: 32px">
                          <q-icon
                            :name="item.status === 'blocked' ? 'lock_open' : 'block'"
                            size="18px"
                          />
                        </q-item-section>
                        <q-item-section>
                          {{ item.status === 'blocked' ? 'Desbloquear' : 'Bloquear' }}
                        </q-item-section>
                      </q-item>
                      <q-separator />
                      <q-item
                        v-close-popup
                        clickable
                        class="text-negative"
                        :disable="isCurrentUser(item)"
                        @click="openRemoveDialog(item)"
                      >
                        <q-item-section avatar style="min-width: 32px">
                          <q-icon name="delete_outline" size="18px" />
                        </q-item-section>
                        <q-item-section>Remover</q-item-section>
                      </q-item>
                    </q-list>
                  </q-menu>
                </q-btn>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <q-dialog v-model="createDialogOpen">
      <q-card style="min-width: 360px; max-width: 540px; width: 100%">
        <q-card-section>
          <div class="text-h6">Convidar nova conta</div>
        </q-card-section>
        <q-card-section class="q-gutter-md">
          <q-input
            v-model="createForm.realName"
            outlined
            label="Nome Completo"
            maxlength="120"
          />
          <q-input
            v-model="createForm.email"
            outlined
            type="email"
            label="E-mail institucional"
            maxlength="160"
          />
          <div class="picker-section">
            <span class="picker-label">Papéis de acesso</span>
            <div class="roles-picker-list">
              <button
                v-for="role in availableRoleOptions"
                :key="role.value"
                type="button"
                class="role-choice-btn"
                :class="{
                  'is-selected': createForm.roles.includes(role.value),
                }"
                :aria-pressed="createForm.roles.includes(role.value)"
                @click="toggleRoleInList(createForm.roles, role.value)"
              >
                <div class="role-choice-header">
                  <span class="role-chip" :class="`role-${role.value}`">{{
                    role.label
                  }}</span>
                  <q-icon
                    :name="
                      createForm.roles.includes(role.value)
                        ? 'check_box'
                        : 'check_box_outline_blank'
                    "
                    size="20px"
                  />
                </div>
                <span class="record-subtext">{{ role.description }}</span>
              </button>
            </div>
          </div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancelar" v-close-popup />
          <q-btn
            color="primary"
            unelevated
            no-caps
            label="Gerar convite"
            :loading="creating"
            @click="submitCreateUser"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="rolesDialogOpen">
      <q-card style="min-width: 360px; max-width: 520px; width: 100%">
        <q-card-section>
          <div class="text-h6">Papéis da conta</div>
          <p v-if="editingUser" class="record-subtext">
            {{ editingUser.realName || editingUser.name }} ({{ editingUser.email }})
          </p>
        </q-card-section>
        <q-card-section class="q-gutter-md">
          <div class="roles-picker-list">
            <button
              v-for="role in availableRoleOptions"
              :key="role.value"
              type="button"
              class="role-choice-btn"
              :class="{ 'is-selected': editingRoles.includes(role.value) }"
              :aria-pressed="editingRoles.includes(role.value)"
              @click="toggleRoleInList(editingRoles, role.value)"
            >
              <div class="role-choice-header">
                <span class="role-chip" :class="`role-${role.value}`">{{
                  role.label
                }}</span>
                <q-icon
                  :name="
                    editingRoles.includes(role.value)
                      ? 'check_box'
                      : 'check_box_outline_blank'
                  "
                  size="20px"
                />
              </div>
              <span class="record-subtext">{{ role.description }}</span>
            </button>
          </div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancelar" v-close-popup />
          <q-btn
            color="primary"
            unelevated
            no-caps
            label="Salvar papéis"
            :loading="savingRoles"
            @click="submitUpdateRoles"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="linkDialogOpen">
      <q-card style="min-width: 360px; max-width: 540px; width: 100%">
        <q-card-section>
          <div class="text-h6">{{ generatedLinkTitle }}</div>
        </q-card-section>
        <q-card-section class="q-gutter-md">
          <p v-if="generatedLinkMode === 'password_reset'" class="invitation-link-notice">
            Este link é de <strong>uso único</strong> e válido por
            <strong>24 horas</strong>. Envie-o para a pessoa abrir o link e confirmar seu
            nome completo e nome de usuário para definir a nova senha.
          </p>
          <p v-else class="invitation-link-notice">
            Este link é de <strong>uso único</strong> e válido por
            <strong>24 horas</strong>. Envie-o diretamente para a pessoa convidada
            concluir o cadastro.
          </p>
          <q-input
            :model-value="generatedLink"
            outlined
            readonly
            :label="
              generatedLinkMode === 'password_reset'
                ? 'Link de redefinição'
                : 'Link de convite'
            "
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Fechar" v-close-popup />
          <q-btn
            color="primary"
            unelevated
            no-caps
            icon="content_copy"
            label="Copiar link"
            @click="copyInvitationLink"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="removeDialogOpen">
      <q-card style="min-width: 360px; max-width: 460px; width: 100%">
        <q-card-section>
          <div class="text-h6">Remover conta</div>
        </q-card-section>
        <q-card-section>
          <p>
            Tem certeza de que deseja remover a conta de
            <strong>{{ removingUser?.realName || removingUser?.name }}</strong>
            ({{ removingUser?.email }})? As sessões ativas serão encerradas.
          </p>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancelar" v-close-popup />
          <q-btn
            color="negative"
            unelevated
            no-caps
            label="Confirmar remoção"
            :loading="removing"
            @click="confirmRemoveUser"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </section>
</template>
<style scoped>
.workspace-page {
  width: min(1240px, 100%);
  margin-inline: auto;
  padding: 28px 32px 24px;
}
.users-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 18px;
}
.users-search-input {
  flex: 1 1 280px;
  max-width: 420px;
  background: var(--surface, #fff);
}
.users-status-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.status-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 5px 12px;
  border: 1px solid var(--line, #dce2eb);
  border-radius: 24px;
  background: var(--surface, #fff);
  color: var(--muted, #53627a);
  font-size: 0.8125rem;
  font-weight: 500;
  cursor: pointer;
}
.status-filter-count {
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  padding: 1px 6px;
  border-radius: 99px;
  background: var(--soft, #f1f4f9);
  color: var(--muted, #53627a);
}
.status-filter-chip.is-active {
  border-color: var(--blue, #1746c8);
  background: var(--blue-soft, #eaf0ff);
  color: var(--blue, #1746c8);
  font-weight: 600;
}
.status-filter-chip.is-active .status-filter-count {
  background: rgba(23, 70, 200, 0.14);
  color: var(--blue, #1746c8);
}
.records-card {
  background: var(--surface, #fff);
  border: 1px solid var(--line, #dce2eb);
  border-radius: 14px;
  overflow-x: auto;
}
.records-table {
  width: 100%;
  border-collapse: collapse;
}
.records-table th,
.records-table td {
  padding: 16px 20px;
  text-align: left;
  vertical-align: middle;
  font-size: 0.8125rem;
}
.records-table thead th {
  background: var(--soft, #f5f7fa);
  color: var(--muted, #53627a);
  font-weight: 500;
  font-size: 0.75rem;
  padding-block: 12px;
}
.records-table tbody tr + tr {
  border-top: 1px solid var(--line, #dce2eb);
}
.users-empty-cell {
  text-align: center !important;
  color: var(--muted, #53627a);
  padding: 36px 20px !important;
}
.user-person-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.user-list-avatar {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--blue-soft, #eaf0ff);
  color: var(--blue, #1746c8);
  font-size: 0.75rem;
  font-weight: 600;
  overflow: hidden;
  flex: none;
  border: 1px solid var(--line, #dce2eb);
}
.user-list-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.user-person-cell {
  display: grid;
  gap: 2px;
}
.user-name-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.self-account-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 99px;
  background: var(--blue-soft, #eaf0ff);
  color: var(--blue, #1746c8);
  font-size: 0.72rem;
  font-weight: 600;
}
.record-subtext {
  color: var(--muted, #53627a);
  font-size: 0.78rem;
  margin: 0;
}
.user-roles-cell {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.role-chip {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 99px;
  font-size: 0.75rem;
  font-weight: 600;
  background: var(--soft, #f5f7fa);
  color: var(--text, #17233b);
}
.role-chip.role-admin {
  background: #111827;
  color: #ffffff;
}
.role-chip.role-coadmin {
  background: #fef3c7;
  color: #b45309;
}
.role-chip.role-moderator {
  background: #fde8e8;
  color: #b91c1c;
}
.role-chip.role-editor {
  background: #e6f4ea;
  color: #137333;
}
.user-status-cell {
  display: grid;
  justify-items: start;
  gap: 4px;
}
.status-pill {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 99px;
  font-size: 0.75rem;
  font-weight: 600;
}
.status-pill.is-published {
  background: #e1f2e8;
  color: #206244;
}
.status-pill.is-pending {
  background: #fff3cd;
  color: #705000;
}
.status-pill.is-expired {
  background: #fce1ef;
  color: #9d225d;
}
.status-pill.is-inactive {
  background: var(--soft, #f5f7fa);
  color: var(--muted, #53627a);
}
.presence-line {
  font-size: 0.75rem;
  color: var(--muted, #53627a);
}
.presence-line.presence-online {
  color: #15803d;
  font-weight: 500;
}
.presence-line.presence-away {
  color: #b45309;
  font-weight: 500;
}
.record-actions {
  white-space: nowrap;
}
.record-actions-group {
  display: flex;
  align-items: center;
  gap: 8px;
}
.record-actions-group :deep(.q-btn) {
  border-radius: 9px;
}
.picker-section {
  display: grid;
  gap: 8px;
}
.picker-label {
  font-size: 0.85rem;
  font-weight: 500;
  color: var(--muted, #53627a);
}
.roles-picker-list {
  display: grid;
  gap: 8px;
}
.role-choice-btn {
  display: grid;
  gap: 4px;
  text-align: left;
  padding: 10px 12px;
  border: 1px solid var(--line, #dce2eb);
  border-radius: 10px;
  background: var(--surface, #fff);
  color: inherit;
  cursor: pointer;
}
.role-choice-btn.is-selected {
  border-color: var(--blue, #1746c8);
  box-shadow: 0 0 0 2px rgb(23 70 200 / 18%);
}
.role-choice-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.invitation-link-notice {
  font-size: 0.85rem;
  color: var(--muted, #53627a);
  line-height: 1.5;
}
</style>
