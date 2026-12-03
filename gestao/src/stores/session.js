import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useManagementCatalog } from './catalog'
import * as authService from '../services/authService'

export const SESSION_SYNC_KEY = 'vg_session_sync'

export function notifySessionChange() {
  try {
    localStorage.setItem(SESSION_SYNC_KEY, String(Date.now()))
  } catch {
    // localStorage pode estar indisponível (modo privado ou bloqueado).
  }
}

export const useManagementSession = defineStore('managementSession', () => {
  const user = ref(null)
  const initialized = ref(false)
  const loading = ref(false)
  let initialization = null

  async function initialize({ force = false } = {}) {
    if (initialized.value && !force) return user.value
    if (initialization) return initialization
    loading.value = true
    initialization = authService
      .currentAccount()
      .then((account) => {
        user.value = account
        initialized.value = true
        return account
      })
      .catch((error) => {
        user.value = null
        initialized.value = true
        throw error
      })
      .finally(() => {
        loading.value = false
        initialization = null
      })
    return initialization
  }

  async function login(credentials) {
    loading.value = true
    try {
      user.value = await authService.login(credentials)
      initialized.value = true
      notifySessionChange()
      return user.value
    } finally {
      loading.value = false
    }
  }

  function clearLocalSession() {
    user.value = null
    initialized.value = true
    useManagementCatalog().clear()
    notifySessionChange()
  }

  function updateUser(patch) {
    if (!user.value || !patch) return
    user.value = { ...user.value, ...patch }
  }

  async function leave() {
    let failure
    try {
      await authService.logout()
    } catch (error) {
      failure = error
    }
    clearLocalSession()
    if (failure) throw failure
  }

  return {
    user,
    active: computed(() => Boolean(user.value)),
    initialized,
    loading,
    initialize,
    login,
    leave,
    clearLocalSession,
    updateUser,
  }
})
