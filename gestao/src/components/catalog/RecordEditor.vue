<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useQuasar } from 'quasar'
import { useManagementCatalog } from '../../stores/catalog'
import { useManagementSession } from '../../stores/session'
import { buildActionConfirmation } from '../../utils/records'
import ConfirmActionDialog from '../shared/ConfirmActionDialog.vue'
import RecordFields from './RecordFields.vue'

const open = defineModel({ type: Boolean, default: false })
const props = defineProps({
  record: { type: Object, default: null },
  kind: { type: String, default: 'box' },
})
const catalog = useManagementCatalog()
const session = useManagementSession()
const quasar = useQuasar()
const form = ref(null)
const draft = ref({})
const baseline = ref('')
const error = ref('')
const photoError = ref('')
const saving = ref(false)
const validating = ref(false)
const validationIntent = ref('draft')
const processing = ref(false)
const confirmingDiscard = ref(false)
const pendingAction = ref(null)
const confirmActionOpen = computed({
  get: () => Boolean(pendingAction.value),
  set: (value) => {
    if (!value && !saving.value) pendingAction.value = null
  },
})
let discardResolver = null
const busy = computed(() => saving.value || processing.value)
const dirty = computed(() => open.value && JSON.stringify(draft.value) !== baseline.value)
const title = computed(
  () =>
    `${props.record ? 'Editar' : 'Novo'} ${draft.value.kind === 'product' ? 'produto' : 'box'}`,
)
const canModerate = computed(() => {
  const roles = session.user?.roles || []
  return (
    roles.includes('moderator') || roles.includes('coadmin') || roles.includes('admin')
  )
})
const canApprove = computed(
  () => canModerate.value && props.record?.status === 'em-revisao',
)
const canPublish = computed(
  () =>
    canModerate.value &&
    props.record?.status === 'pronto' &&
    props.record?.contentStatus !== 'inactive',
)
const canDeactivate = computed(
  () =>
    Boolean(props.record) &&
    canModerate.value &&
    props.record?.contentStatus !== 'inactive',
)
const canReactivate = computed(
  () =>
    Boolean(props.record) &&
    canModerate.value &&
    props.record?.contentStatus === 'inactive' &&
    props.record?.status === 'pronto',
)
const canDeleteBox = computed(
  () =>
    Boolean(props.record) &&
    canModerate.value &&
    props.record?.kind === 'box' &&
    props.record?.contentStatus !== 'published',
)
const visibilityNotice = computed(() => {
  const label = draft.value.kind === 'product' ? 'Este produto' : 'Este box'
  if (props.record?.contentStatus === 'published') {
    return `${label} está no ar na vitrine. Suas edições não alteram a versão publicada até você enviar para a revisão.`
  }
  if (props.record?.contentStatus === 'inactive') {
    return `${label} está inativado (fora do ar). As edições ficam em revisão até você publicar novamente.`
  }
  return `${label} ainda não está publicado (fora do ar). As alterações ficam salvas na revisão de trabalho até a publicação.`
})

watch(
  open,
  (visible) => {
    pendingAction.value = null
    if (!visible) return
    validationIntent.value = 'draft'
    error.value = ''
    photoError.value = ''
    draft.value = {
      kind: props.kind,
      name: '',
      description: '',
      category: '',
      status: 'rascunho',
      boxId: null,
      price: null,
      owner: '',
      number: '',
      photos: [],
      image: '',
      ownerPhoto: '',
      ...JSON.parse(JSON.stringify(props.record || {})),
    }
    if (draft.value.kind === 'product') {
      draft.value.photos = [
        ...(Array.isArray(props.record?.photos)
          ? draft.value.photos
          : draft.value.image
            ? [draft.value.image]
            : []),
      ]
      draft.value.image = draft.value.photos[0] || ''
    }
    baseline.value = JSON.stringify(draft.value)
  },
  { immediate: true },
)
watch(
  () => draft.value.photos?.length,
  (length) => {
    if (length) photoError.value = ''
  },
)

function confirmDiscard() {
  if (!dirty.value) return Promise.resolve(true)
  if (discardResolver) return Promise.resolve(false)
  confirmingDiscard.value = true
  return new Promise((resolve) => {
    discardResolver = resolve
  })
}
function answerDiscard(discard) {
  confirmingDiscard.value = false
  const resolve = discardResolver
  discardResolver = null
  resolve?.(discard)
}
async function requestClose(visible = false) {
  if (visible || busy.value || validating.value || confirmActionOpen.value) return
  if (await confirmDiscard()) open.value = false
}
onBeforeRouteLeave(async () => {
  if (!open.value) return true
  if (busy.value || validating.value || confirmActionOpen.value) return false
  const leave = await confirmDiscard()
  if (leave) open.value = false
  return leave
})
function beforeUnload(event) {
  if (!dirty.value && !busy.value) return
  event.preventDefault()
  event.returnValue = ''
}
window.addEventListener('beforeunload', beforeUnload)
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnload)
  discardResolver?.(false)
  pendingAction.value = null
})
async function save(intent, approve = false) {
  if (busy.value || validating.value) return
  validating.value = true
  validationIntent.value = intent
  error.value = ''
  photoError.value = ''
  await nextTick()
  const valid = await form.value.validate()
  validating.value = false
  if (
    intent === 'review' &&
    draft.value.kind === 'product' &&
    !draft.value.photos.length
  ) {
    photoError.value = 'Adicione pelo menos uma foto para enviar o produto à revisão.'
  }
  if (!valid || photoError.value) return
  saving.value = true
  try {
    if (approve && !dirty.value && props.record?.status === 'em-revisao') {
      await catalog.approve(props.record)
    } else {
      const saved = await catalog.save(draft.value, { intent })
      // Se a aprovação falhar, mantenha a identidade do cadastro já salvo para tentar outra vez.
      draft.value = JSON.parse(JSON.stringify(saved))
      if (approve) await catalog.approve(saved)
    }
    baseline.value = JSON.stringify(draft.value)
    open.value = false
    quasar.notify({
      type: 'positive',
      message: approve
        ? 'Revisão aprovada e pronta para publicação.'
        : intent === 'review'
          ? 'Enviado para revisão.'
          : 'Rascunho salvo com sucesso.',
      position: 'top-right',
    })
  } catch (failure) {
    photoError.value = failure.fields?.photos || failure.fields?.ownerPhoto || ''
    error.value = [
      failure.message || 'Não foi possível guardar o cadastro. Tente novamente.',
      ...Object.entries(failure.fields || {})
        .filter(([field]) => field !== 'photos' && field !== 'ownerPhoto')
        .map(([, message]) => message),
    ].join(' ')
  } finally {
    saving.value = false
  }
}

async function runModalStatusAction(actionFn, successMsg) {
  if (busy.value || validating.value || !props.record) return
  saving.value = true
  error.value = ''
  try {
    await actionFn(props.record)
    open.value = false
    quasar.notify({
      type: 'positive',
      message: successMsg,
      position: 'top-right',
    })
  } catch (failure) {
    const details = failure.details
      ? Object.values(failure.details).flat().filter(Boolean).join(' ')
      : ''
    error.value = [failure.message || 'Não foi possível concluir a ação.', details]
      .filter(Boolean)
      .join(' ')
  } finally {
    saving.value = false
  }
}

function requestModalAction(action) {
  if (busy.value || validating.value || !props.record) return
  const config = buildActionConfirmation(action, props.record)
  if (!config) return
  pendingAction.value = { action, ...config }
}

async function confirmModalAction() {
  if (!pendingAction.value || busy.value || validating.value || !props.record) return
  const { action } = pendingAction.value
  const actionMap = {
    deactivate: [catalog.deactivate, 'Cadastro inativado e retirado da vitrine pública.'],
    reactivate: [
      catalog.reactivate,
      'Cadastro reativado e publicado novamente na vitrine pública.',
    ],
    delete: [catalog.removeBox, 'Box excluído definitivamente.'],
  }
  const entry = actionMap[action]
  if (!entry) return
  try {
    await runModalStatusAction(entry[0], entry[1])
  } finally {
    pendingAction.value = null
  }
}
</script>
<template>
  <q-dialog
    :model-value="open"
    :persistent="busy || validating || confirmingDiscard || confirmActionOpen"
    :maximized="quasar.screen.width <= 700"
    :aria-label="title"
    aria-describedby="editor-local-note"
    @update:model-value="requestClose"
  >
    <q-card class="record-editor">
      <q-form ref="form" @submit.prevent="save('draft')">
        <q-card-section class="editor-heading">
          <div>
            <h2>{{ title }}</h2>
            <p>Guarde um rascunho ou envie o cadastro para revisão.</p>
          </div>
          <q-btn
            flat
            round
            icon="close"
            aria-label="Fechar formulário"
            :disable="busy || validating"
            @click="requestClose()"
          />
        </q-card-section>
        <q-card-section class="editor-content">
          <p id="editor-local-note" class="editor-notice">
            <q-icon name="info_outline" />{{ visibilityNotice }}
          </p>
          <p v-if="error" class="form-error" role="alert">{{ error }}</p>
          <RecordFields
            v-model="draft"
            :categories="catalog.categories"
            :boxes="catalog.boxes"
            :disabled="busy"
            :photo-error="photoError"
            :validation-intent="validationIntent"
            @processing="processing = $event"
          />
        </q-card-section>
        <q-card-actions class="editor-actions">
          <div class="editor-actions-secondary">
            <q-btn
              v-if="canDeleteBox"
              flat
              dense
              no-wrap
              color="negative"
              no-caps
              label="Excluir"
              :aria-label="'Excluir definitivamente'"
              :disable="busy || validating"
              @click="requestModalAction('delete')"
            />
            <q-btn
              v-if="canDeactivate"
              flat
              dense
              no-wrap
              color="negative"
              no-caps
              label="Inativar"
              :disable="busy || validating"
              @click="requestModalAction('deactivate')"
            />
            <q-btn
              v-if="canReactivate"
              color="positive"
              text-color="white"
              unelevated
              dense
              no-wrap
              no-caps
              label="Reativar"
              :disable="busy || validating"
              @click="requestModalAction('reactivate')"
            />
            <q-btn
              flat
              dense
              no-wrap
              no-caps
              label="Cancelar"
              :disable="busy || validating"
              @click="requestClose()"
            />
          </div>
          <div class="editor-actions-primary">
            <q-btn
              outline
              dense
              no-wrap
              no-caps
              label="Salvar rascunho"
              :disable="busy || validating"
              :loading="saving"
              @click="save('draft')"
            />
            <q-btn
              :outline="canApprove || canPublish"
              :unelevated="!canApprove && !canPublish"
              color="primary"
              dense
              no-wrap
              no-caps
              label="Enviar para revisão"
              :disable="busy || validating"
              @click="save('review')"
            />
            <q-btn
              v-if="canApprove"
              color="primary"
              unelevated
              dense
              no-wrap
              no-caps
              label="Aprovar revisão"
              :disable="busy || validating"
              @click="save('review', true)"
            />
            <q-btn
              v-if="canPublish"
              color="primary"
              unelevated
              dense
              no-wrap
              no-caps
              label="Publicar"
              :disable="busy || validating"
              @click="
                runModalStatusAction(
                  catalog.publish,
                  'Publicado com sucesso na vitrine pública.',
                )
              "
            />
          </div>
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
  <q-dialog
    :model-value="confirmingDiscard"
    persistent
    aria-label="Descartar alterações?"
  >
    <q-card class="discard-confirmation">
      <q-card-section
        ><h3>Descartar alterações?</h3>
        <p>As alterações deste formulário ainda não foram guardadas.</p></q-card-section
      >
      <q-card-actions align="right"
        ><q-btn
          flat
          no-caps
          label="Continuar editando"
          @click="answerDiscard(false)" /><q-btn
          color="negative"
          unelevated
          no-caps
          label="Descartar alterações"
          @click="answerDiscard(true)"
      /></q-card-actions>
    </q-card>
  </q-dialog>
  <ConfirmActionDialog
    v-model="confirmActionOpen"
    :title="pendingAction?.title"
    :message="pendingAction?.message"
    :confirm-label="pendingAction?.confirmLabel"
    :confirm-color="pendingAction?.confirmColor"
    :confirm-text-color="pendingAction?.confirmTextColor"
    :loading="saving"
    @confirm="confirmModalAction"
    @cancel="pendingAction = null"
  />
</template>
