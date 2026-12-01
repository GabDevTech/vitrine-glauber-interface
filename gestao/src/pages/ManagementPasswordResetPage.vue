<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import ManagementBrand from '../components/layout/ManagementBrand.vue'
import { useManagementCatalog } from '../stores/catalog'
import { useManagementSession } from '../stores/session'
import { AuthApiError, completePasswordReset } from '../services/authService'

const router = useRouter()
const session = useManagementSession()
const catalog = useManagementCatalog()
const token = ref('')
const realName = ref('')
const username = ref('')
const email = ref('')
const password = ref('')
const passwordConfirmation = ref('')
const loading = ref(false)
const error = ref('')
const submitted = ref(false)
const reviewing = ref(false)
const passwordVisible = ref(false)
const passwordConfirmationVisible = ref(false)

const resetTokenStorageKey = 'vg_password_reset_token'
const tokenMissing = computed(() => !token.value)

onMounted(() => {
  const params = new URLSearchParams(window.location.hash.slice(1))
  const tokenFromUrl = params.get('token') || ''
  if (tokenFromUrl) {
    token.value = tokenFromUrl
    sessionStorage.setItem(resetTokenStorageKey, tokenFromUrl)
  } else {
    token.value = sessionStorage.getItem(resetTokenStorageKey) || ''
  }
  window.history.replaceState(
    window.history.state,
    '',
    window.location.pathname + window.location.search,
  )
  if (!token.value) {
    error.value =
      'O link de redefinição está incompleto. Peça ao administrador que gere um novo.'
  }
})

async function submit() {
  error.value = ''
  if (!reviewing.value) {
    if (password.value !== passwordConfirmation.value) {
      error.value = 'As senhas não coincidem.'
      return
    }
    reviewing.value = true
    return
  }
  loading.value = true
  try {
    await completePasswordReset({
      token: token.value,
      realName: realName.value.trim(),
      username: username.value.trim().replace(/^@+/, ''),
      email: email.value.trim(),
      password: password.value,
    })
    submitted.value = true
    sessionStorage.removeItem(resetTokenStorageKey)
    session.user = null
    catalog.clear()
    await router.replace({ path: '/gestao/login', query: { senha: 'redefinida' } })
  } catch (cause) {
    if (
      cause instanceof AuthApiError &&
      cause.code === 'PASSWORD_RESET_IDENTITY_MISMATCH'
    ) {
      reviewing.value = false
      error.value =
        'Os dados de identificação informados (nome completo, usuário ou e-mail) não correspondem a esta conta.'
    } else if (cause instanceof AuthApiError && cause.code === 'RESET_TOKEN_EXPIRED') {
      error.value = 'Este link de redefinição expirou. Peça um novo ao administrador.'
    } else if (
      cause instanceof AuthApiError &&
      (cause.code === 'RESET_ATTEMPTS_EXCEEDED' || cause.status === 429)
    ) {
      error.value = 'Limite de tentativas atingido. Peça um novo link ao administrador.'
    } else if (cause instanceof AuthApiError && cause.code === 'INVALID_RESET_TOKEN') {
      error.value = 'Este link de redefinição não existe, já foi usado ou foi revogado.'
    } else if (cause instanceof AuthApiError && cause.code === 'INVALID_REAL_NAME') {
      reviewing.value = false
      error.value = 'Informe um nome completo entre 2 e 130 caracteres.'
    } else if (cause instanceof AuthApiError && cause.code === 'INVALID_USERNAME') {
      reviewing.value = false
      error.value =
        'O nome de usuário deve ter de 3 a 30 caracteres e usar letras, números, ponto, hífen ou sublinhado.'
    } else if (cause instanceof AuthApiError && cause.code === 'INVALID_PASSWORD') {
      reviewing.value = false
      error.value = 'A senha deve ter entre 8 e 130 caracteres.'
    } else if (cause instanceof AuthApiError && cause.code === 'CSRF_VALIDATION_FAILED') {
      error.value =
        'A validação de segurança expirou. Atualize a página e tente novamente.'
    } else if (cause instanceof AuthApiError && cause.code === 'UNTRUSTED_ORIGIN') {
      error.value =
        'O endereço desta página não foi autorizado pela API. Acesse a gestão pelo endereço configurado.'
    } else if (!(cause instanceof AuthApiError) || cause.status >= 500) {
      error.value =
        'Não foi possível concluir agora. Verifique se a API está ativa e tente novamente.'
    } else {
      error.value =
        'Não foi possível validar os dados. Revise o formulário e tente novamente.'
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="management-login">
    <aside class="login-art" aria-label="Vitrine Glauber">
      <ManagementBrand :linked="false" negative />
      <div class="login-art-content">
        <h2>Um acesso seguro <span>para sua conta.</span></h2>
      </div>
    </aside>
    <section class="login-copy" aria-labelledby="reset-title">
      <div class="login-entry">
        <header class="login-heading">
          <h1 id="reset-title">Redefinir senha</h1>
          <p>
            Confirme seu nome completo, nome de usuário e e-mail para definir uma nova
            senha.
          </p>
        </header>
        <form class="login-form" @submit.prevent="submit">
          <template v-if="!reviewing">
            <q-input
              v-model="realName"
              outlined
              label="Nome completo"
              autocomplete="off"
              maxlength="130"
              required
            />
            <q-input
              v-model="username"
              outlined
              label="Nome de usuário"
              hint="Informe seu nome de usuário."
              autocomplete="off"
              maxlength="30"
              required
            />
            <q-input
              v-model="email"
              outlined
              type="email"
              label="E-mail da conta"
              hint="Confirme o e-mail cadastrado nesta conta."
              autocomplete="off"
              maxlength="254"
              required
            />
            <q-input
              v-model="password"
              outlined
              label="Nova senha"
              :type="passwordVisible ? 'text' : 'password'"
              autocomplete="new-password"
              minlength="8"
              maxlength="130"
              required
            >
              <template #append>
                <q-btn
                  flat
                  dense
                  no-caps
                  type="button"
                  :label="passwordVisible ? 'Ocultar' : 'Mostrar'"
                  :aria-label="passwordVisible ? 'Ocultar senha' : 'Mostrar senha'"
                  @click="passwordVisible = !passwordVisible"
                />
              </template>
            </q-input>
            <q-input
              v-model="passwordConfirmation"
              outlined
              label="Confirmar nova senha"
              :type="passwordConfirmationVisible ? 'text' : 'password'"
              autocomplete="new-password"
              minlength="8"
              maxlength="130"
              required
            >
              <template #append>
                <q-btn
                  flat
                  dense
                  no-caps
                  type="button"
                  :label="passwordConfirmationVisible ? 'Ocultar' : 'Mostrar'"
                  :aria-label="
                    passwordConfirmationVisible
                      ? 'Ocultar confirmação de senha'
                      : 'Mostrar confirmação de senha'
                  "
                  @click="passwordConfirmationVisible = !passwordConfirmationVisible"
                />
              </template>
            </q-input>
          </template>
          <div v-else class="invitation-review" aria-live="polite">
            <h2>Confirme seus dados</h2>
            <p>
              Confira seu nome completo e nome de usuário antes de gravar a nova senha.
            </p>
            <dl>
              <dt>Nome completo</dt>
              <dd>{{ realName }}</dd>
              <dt>Nome de usuário</dt>
              <dd>{{ username }}</dd>
              <dt>E-mail</dt>
              <dd>{{ email }}</dd>
            </dl>
            <q-btn
              outline
              no-caps
              type="button"
              color="primary"
              icon="arrow_back"
              label="Voltar e corrigir"
              :disable="loading"
              @click="reviewing = false"
            />
          </div>
          <p v-if="error" class="login-error" role="alert">{{ error }}</p>
          <q-btn
            class="login-submit"
            type="submit"
            color="primary"
            unelevated
            no-caps
            :label="reviewing ? 'Confirmar e gravar nova senha' : 'Revisar meus dados'"
            :loading="loading"
            :disable="loading || tokenMissing || submitted"
          />
          <p class="login-note">
            A nova senha deve ter entre 8 e 130 caracteres. Depois de concluir, você será
            levado à tela de login para entrar com a nova senha.
          </p>
        </form>
      </div>
    </section>
  </main>
</template>
