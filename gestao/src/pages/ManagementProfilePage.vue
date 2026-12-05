<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import PageHeading from '../components/shared/PageHeading.vue'
import ManagementState from '../components/shared/ManagementState.vue'
import { managementApi } from '../services/managementApi'
import { useManagementSession } from '../stores/session'

const router = useRouter()
const quasar = useQuasar()
const session = useManagementSession()

const profile = ref(null)
const loading = ref(false)
const loadError = ref('')

const avatarInput = ref(null)
const uploadingAvatar = ref(false)
const removingAvatar = ref(false)
const avatarError = ref('')

const passwordFormOpen = ref(false)
const changingPassword = ref(false)
const passwordError = ref('')
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const showCurrentPassword = ref(false)
const showNewPassword = ref(false)
const showConfirmPassword = ref(false)

const roleLabels = {
  admin: 'Admin',
  coadmin: 'Co-admin',
  moderator: 'Moderador',
  editor: 'Editor',
}

const statusLabels = {
  active: 'Ativa',
  pending_invitation: 'Convite pendente',
  blocked: 'Bloqueada',
  invitation_expired: 'Convite expirado',
  removed: 'Removida',
}

const initials = computed(() => {
  const source = (
    profile.value?.realName ||
    profile.value?.username ||
    session.user?.realName ||
    session.user?.username ||
    'VG'
  ).trim()
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2)
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  return source.slice(0, 2).toUpperCase() || 'VG'
})

function roleLabel(role) {
  return roleLabels[role] || role
}

function formatDate(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

async function loadProfile() {
  loading.value = true
  loadError.value = ''
  try {
    const response = await managementApi.getMyProfile()
    profile.value = response?.data || null
    if (profile.value) {
      session.updateUser({
        realName: profile.value.realName,
        username: profile.value.username,
        email: profile.value.email,
        roles: profile.value.roles,
        avatarUrl: profile.value.avatarUrl,
      })
    }
  } catch (failure) {
    loadError.value =
      failure?.message || 'Não foi possível carregar os dados do seu perfil.'
  } finally {
    loading.value = false
  }
}

function triggerAvatarPicker() {
  avatarError.value = ''
  avatarInput.value?.click()
}

async function handleAvatarSelected(event) {
  const file = event.target?.files?.[0]
  if (event.target) event.target.value = ''
  if (!file) return

  avatarError.value = ''
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    avatarError.value = 'Use uma imagem nos formatos JPG, PNG ou WebP.'
    return
  }
  if (file.size > 8 * 1024 * 1024) {
    avatarError.value = 'A imagem deve ter no máximo 8 MB.'
    return
  }

  uploadingAvatar.value = true
  try {
    const response = await managementApi.uploadMyAvatar(file)
    if (response?.data) {
      profile.value = response.data
      session.updateUser({ avatarUrl: response.data.avatarUrl })
    }
    quasar.notify({
      type: 'positive',
      message: 'Foto de perfil atualizada.',
    })
  } catch (failure) {
    avatarError.value = failure?.message || 'Não foi possível enviar a foto de perfil.'
  } finally {
    uploadingAvatar.value = false
  }
}

async function removeAvatar() {
  if (removingAvatar.value || !profile.value?.avatarUrl) return
  avatarError.value = ''
  removingAvatar.value = true
  try {
    const response = await managementApi.removeMyAvatar()
    if (response?.data) {
      profile.value = response.data
      session.updateUser({ avatarUrl: null })
    }
    quasar.notify({
      type: 'positive',
      message: 'Foto de perfil removida.',
    })
  } catch (failure) {
    avatarError.value = failure?.message || 'Não foi possível remover a foto de perfil.'
  } finally {
    removingAvatar.value = false
  }
}

function openPasswordForm() {
  passwordError.value = ''
  currentPassword.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
  showCurrentPassword.value = false
  showNewPassword.value = false
  showConfirmPassword.value = false
  passwordFormOpen.value = true
}

function closePasswordForm() {
  passwordFormOpen.value = false
  passwordError.value = ''
  currentPassword.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
}

async function submitPasswordChange() {
  if (changingPassword.value) return
  passwordError.value = ''

  if (!currentPassword.value) {
    passwordError.value = 'Informe sua senha atual.'
    return
  }
  if ([...newPassword.value].length < 8 || [...newPassword.value].length > 130) {
    passwordError.value = 'A nova senha deve ter entre 8 e 130 caracteres.'
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    passwordError.value = 'A confirmação da nova senha não coincide.'
    return
  }
  if (newPassword.value === currentPassword.value) {
    passwordError.value = 'A nova senha deve ser diferente da senha atual.'
    return
  }

  changingPassword.value = true
  try {
    await managementApi.changeMyPassword({
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
      confirmPassword: confirmPassword.value,
    })
    session.clearLocalSession()
    quasar.notify({
      type: 'positive',
      message: 'Senha alterada. Entre novamente com sua nova senha.',
    })
    await router.replace({ path: '/gestao/login', query: { senha: 'alterada' } })
  } catch (failure) {
    passwordError.value = failure?.message || 'Não foi possível alterar a senha agora.'
  } finally {
    changingPassword.value = false
  }
}

onMounted(() => {
  loadProfile()
})
</script>

<template>
  <q-page class="management-page">
    <PageHeading
      title="Meu perfil"
      description="Consulte os dados da sua conta, personalize sua foto de perfil e gerencie sua senha."
    />

    <ManagementState
      :loading="loading && !profile"
      :error="loadError"
      @retry="loadProfile"
    >
      <div v-if="profile" class="profile-grid">
        <section
          class="management-panel profile-card"
          aria-labelledby="profile-identity-heading"
        >
          <header class="panel-heading">
            <div>
              <h2 id="profile-identity-heading">Identidade e foto de perfil</h2>
              <p>
                Sua foto aparece no cabeçalho da gestão e no painel de equipe visível para
                Admin e Co-admins.
              </p>
            </div>
          </header>

          <div class="profile-avatar-section">
            <div class="profile-avatar-preview" aria-hidden="true">
              <img
                v-if="profile.avatarUrl"
                :src="profile.avatarUrl"
                :alt="`Foto de perfil de ${profile.realName}`"
                width="88"
                height="88"
              />
              <span v-else>{{ initials }}</span>
            </div>

            <div class="profile-avatar-controls">
              <div class="profile-avatar-actions">
                <input
                  ref="avatarInput"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  class="sr-only"
                  aria-label="Selecionar foto de perfil"
                  @change="handleAvatarSelected"
                />
                <q-btn
                  color="primary"
                  unelevated
                  no-caps
                  icon="photo_camera"
                  :label="profile.avatarUrl ? 'Alterar foto' : 'Adicionar foto'"
                  :loading="uploadingAvatar"
                  :disable="uploadingAvatar || removingAvatar"
                  @click="triggerAvatarPicker"
                />
                <q-btn
                  v-if="profile.avatarUrl"
                  flat
                  no-caps
                  color="negative"
                  icon="delete_outline"
                  label="Remover foto"
                  :loading="removingAvatar"
                  :disable="uploadingAvatar || removingAvatar"
                  @click="removeAvatar"
                />
              </div>
              <p class="profile-hint">Formatos aceitos: JPG, PNG ou WebP (até 8 MB).</p>
              <p v-if="avatarError" class="profile-error" role="alert">
                {{ avatarError }}
              </p>
            </div>
          </div>

          <dl class="profile-details">
            <div>
              <dt>Nome completo</dt>
              <dd>{{ profile.realName }}</dd>
            </div>
            <div>
              <dt>Nome de usuário</dt>
              <dd>@{{ profile.username }}</dd>
            </div>
            <div>
              <dt>E-mail</dt>
              <dd>{{ profile.email }}</dd>
            </div>
            <div>
              <dt>Papel de acesso</dt>
              <dd class="profile-roles">
                <span
                  v-for="role in profile.roles"
                  :key="role"
                  class="role-chip"
                  :class="`role-${role}`"
                >
                  {{ roleLabel(role) }}
                </span>
              </dd>
            </div>
            <div>
              <dt>Status da conta</dt>
              <dd>
                <span
                  class="status-badge"
                  :class="
                    profile.status === 'active'
                      ? 'status-published'
                      : profile.status === 'blocked' || profile.status === 'removed'
                        ? 'status-inactive'
                        : 'status-draft'
                  "
                >
                  <span aria-hidden="true"></span>
                  {{ statusLabels[profile.status] || profile.status }}
                </span>
              </dd>
            </div>
            <div>
              <dt>Conta ativada em</dt>
              <dd>{{ formatDate(profile.activatedAt || profile.createdAt) }}</dd>
            </div>
          </dl>
        </section>

        <section
          class="management-panel profile-card"
          aria-labelledby="profile-security-heading"
        >
          <header class="panel-heading">
            <div>
              <h2 id="profile-security-heading">Segurança da conta</h2>
              <p>
                Por segurança, sua senha nunca é exibida. Ao alterar a senha, sua sessão
                atual será encerrada e você deverá entrar novamente.
              </p>
            </div>
            <q-btn
              v-if="!passwordFormOpen"
              outline
              color="primary"
              no-caps
              no-wrap
              icon="lock_reset"
              label="Trocar senha"
              style="flex-shrink: 0"
              @click="openPasswordForm"
            />
          </header>

          <form
            v-if="passwordFormOpen"
            class="profile-password-form"
            @submit.prevent="submitPasswordChange"
          >
            <q-input
              v-model="currentPassword"
              outlined
              label="Senha atual"
              :type="showCurrentPassword ? 'text' : 'password'"
              autocomplete="current-password"
              required
            >
              <template #append>
                <q-btn
                  flat
                  round
                  dense
                  type="button"
                  :icon="showCurrentPassword ? 'visibility_off' : 'visibility'"
                  :aria-label="
                    showCurrentPassword ? 'Ocultar senha atual' : 'Mostrar senha atual'
                  "
                  @click="showCurrentPassword = !showCurrentPassword"
                />
              </template>
            </q-input>

            <q-input
              v-model="newPassword"
              outlined
              label="Nova senha"
              hint="Use entre 8 e 130 caracteres."
              :type="showNewPassword ? 'text' : 'password'"
              autocomplete="new-password"
              minlength="8"
              maxlength="130"
              required
            >
              <template #append>
                <q-btn
                  flat
                  round
                  dense
                  type="button"
                  :icon="showNewPassword ? 'visibility_off' : 'visibility'"
                  :aria-label="
                    showNewPassword ? 'Ocultar nova senha' : 'Mostrar nova senha'
                  "
                  @click="showNewPassword = !showNewPassword"
                />
              </template>
            </q-input>

            <q-input
              v-model="confirmPassword"
              outlined
              label="Confirmar nova senha"
              :type="showConfirmPassword ? 'text' : 'password'"
              autocomplete="new-password"
              minlength="8"
              maxlength="130"
              required
            >
              <template #append>
                <q-btn
                  flat
                  round
                  dense
                  type="button"
                  :icon="showConfirmPassword ? 'visibility_off' : 'visibility'"
                  :aria-label="
                    showConfirmPassword
                      ? 'Ocultar confirmação de senha'
                      : 'Mostrar confirmação de senha'
                  "
                  @click="showConfirmPassword = !showConfirmPassword"
                />
              </template>
            </q-input>

            <p v-if="passwordError" class="profile-error" role="alert">
              {{ passwordError }}
            </p>

            <div class="profile-form-actions">
              <q-btn
                flat
                no-caps
                type="button"
                label="Cancelar"
                :disable="changingPassword"
                @click="closePasswordForm"
              />
              <q-btn
                color="primary"
                unelevated
                no-caps
                type="submit"
                label="Salvar nova senha"
                :loading="changingPassword"
              />
            </div>
          </form>
        </section>
      </div>
    </ManagementState>
  </q-page>
</template>

<style scoped>
.profile-grid {
  display: grid;
  gap: 24px;
  max-width: 860px;
}
.profile-avatar-section {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 24px;
  border-bottom: 1px solid var(--line);
}
.profile-avatar-preview {
  display: grid;
  place-items: center;
  width: 88px;
  height: 88px;
  border-radius: 50%;
  background: var(--blue-soft);
  color: var(--blue);
  font-size: 1.5rem;
  font-weight: 600;
  overflow: hidden;
  flex: none;
  border: 1px solid var(--line);
}
.profile-avatar-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.profile-avatar-controls {
  display: grid;
  gap: 8px;
}
.profile-avatar-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}
.profile-hint {
  color: var(--muted);
  font-size: 0.75rem;
}
.profile-error {
  color: #b42318;
  font-size: 0.8125rem;
  font-weight: 500;
}
.profile-details {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px 28px;
  padding: 24px;
  margin: 0;
}
.profile-details dt {
  color: var(--muted);
  font-size: 0.75rem;
  margin-bottom: 4px;
}
.profile-details dd {
  margin: 0;
  color: var(--text);
  font-size: 0.9375rem;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.profile-roles {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.role-chip {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 99px;
  font-size: 0.75rem;
  font-weight: 600;
}
.role-admin {
  background: #111827;
  color: #ffffff;
}
.role-coadmin {
  background: #fef3c7;
  color: #b45309;
}
.role-moderator {
  background: #fde8e8;
  color: #b91c1c;
}
.role-editor {
  background: #e6f4ea;
  color: #137333;
}
.profile-security-summary {
  padding: 20px 24px;
}
.profile-password-masked {
  display: grid;
  gap: 4px;
}
.profile-password-masked span {
  color: var(--muted);
  font-size: 0.75rem;
}
.profile-password-masked strong {
  font-size: 1rem;
  letter-spacing: 0.14em;
  color: var(--text);
}
.profile-password-form {
  display: grid;
  gap: 16px;
  padding: 24px;
  max-width: 480px;
}
.profile-form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: flex-end;
  padding-top: 4px;
}
@media (max-width: 640px) {
  .profile-avatar-section {
    flex-direction: column;
    align-items: flex-start;
  }
  .profile-details {
    grid-template-columns: 1fr;
  }
}
</style>
