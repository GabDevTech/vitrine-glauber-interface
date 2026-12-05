<script setup>
import { computed } from 'vue'
import StatusBadge from '../shared/StatusBadge.vue'
import ManagementImage from '../shared/ManagementImage.vue'
const props = defineProps({ records: Array, review: Boolean, canModerate: Boolean })
defineEmits(['edit', 'approve', 'publish', 'deactivate', 'reactivate', 'delete'])
const hasProducts = computed(() =>
  (props.records || []).some((record) => record.kind === 'product'),
)
const priceLabel = (price) =>
  price === null || price === undefined || price === ''
    ? 'Não informado'
    : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
        Number(price),
      )
const hasSecondaryActions = (record) =>
  props.canModerate &&
  (record.contentStatus !== 'inactive' ||
    (record.kind === 'box' && record.contentStatus !== 'published'))
</script>
<template>
  <div class="record-table-container">
    <table class="record-table" :class="{ 'has-price-col': hasProducts }">
      <caption class="sr-only">
        Cadastros demonstrativos da gestão
      </caption>
      <thead>
        <tr>
          <th scope="col">Cadastro</th>
          <th scope="col">Categoria / box</th>
          <th v-if="hasProducts" scope="col" class="price-col">Preço</th>
          <th scope="col">Status</th>
          <th scope="col" class="actions-cell">Ações</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="record in records" :key="`${record.kind}:${record.id}`">
          <th scope="row">
            <div class="record-identity">
              <ManagementImage :src="record.image" />
              <div>
                <strong>{{ record.name }}</strong>
                <small v-if="record.kind === 'box'">{{
                  record.number || 'Box sem número'
                }}</small>
                <small v-if="record.kind === 'box' && record.owner" class="record-owner">
                  <img
                    v-if="record.ownerPhoto"
                    :src="record.ownerPhoto"
                    alt=""
                    width="24"
                    height="24"
                  />
                  {{ record.owner }}
                </small>
              </div>
            </div>
          </th>
          <td data-label="Categoria / box">
            <span>{{ record.categoryLabel || 'Categoria não informada' }}</span>
            <small v-if="record.boxName">{{ record.boxName }}</small>
          </td>
          <td v-if="hasProducts" data-label="Preço" class="price-col">
            <span
              v-if="record.kind === 'product'"
              class="record-price"
              :class="{
                'is-empty':
                  record.price === null ||
                  record.price === undefined ||
                  record.price === '',
              }"
            >
              {{ priceLabel(record.price) }}
            </span>
            <span v-else class="record-price is-empty">—</span>
          </td>
          <td data-label="Status">
            <div class="status-cell-stack">
              <span
                v-if="record.contentStatus === 'inactive'"
                class="status-badge status-inactive"
              >
                <span aria-hidden="true"></span>Inativado
              </span>
              <StatusBadge v-else :value="record.status" />
              <small class="visibility-caption">
                {{
                  record.contentStatus === 'published'
                    ? 'No ar na vitrine'
                    : record.contentStatus === 'inactive'
                      ? 'Fora do ar'
                      : 'Fora do ar'
                }}
              </small>
            </div>
          </td>
          <td class="actions-cell">
            <div class="table-actions-group">
              <q-btn
                v-if="canModerate && record.status === 'em-revisao'"
                color="primary"
                unelevated
                dense
                no-caps
                label="Aprovar"
                :aria-label="`Aprovar ${record.name}`"
                @click="$emit('approve', record)"
              />
              <q-btn
                v-if="
                  canModerate &&
                  record.status === 'pronto' &&
                  record.contentStatus !== 'inactive'
                "
                color="primary"
                unelevated
                dense
                no-caps
                label="Publicar"
                :aria-label="`Publicar ${record.name}`"
                @click="$emit('publish', record)"
              />
              <q-btn
                v-if="
                  canModerate &&
                  record.contentStatus === 'inactive' &&
                  record.status === 'pronto'
                "
                color="positive"
                text-color="white"
                unelevated
                dense
                no-caps
                label="Reativar"
                :aria-label="`Reativar ${record.name}`"
                @click="$emit('reactivate', record)"
              />
              <q-btn
                outline
                dense
                color="primary"
                no-caps
                :label="review ? 'Revisar' : 'Editar'"
                :aria-label="`${review ? 'Revisar' : 'Editar'} ${record.name}`"
                @click="$emit('edit', record)"
              />
              <q-btn
                v-if="hasSecondaryActions(record)"
                flat
                round
                dense
                color="grey-7"
                icon="more_vert"
                :aria-label="`Mais ações para ${record.name}`"
              >
                <q-menu anchor="bottom right" self="top right">
                  <q-list dense style="min-width: 150px">
                    <q-item
                      v-if="record.contentStatus !== 'inactive'"
                      v-close-popup
                      clickable
                      class="text-negative"
                      @click="$emit('deactivate', record)"
                    >
                      <q-item-section avatar style="min-width: 32px">
                        <q-icon name="visibility_off" size="18px" />
                      </q-item-section>
                      <q-item-section>Inativar</q-item-section>
                    </q-item>
                    <q-item
                      v-if="record.kind === 'box' && record.contentStatus !== 'published'"
                      v-close-popup
                      clickable
                      class="text-negative"
                      @click="$emit('delete', record)"
                    >
                      <q-item-section avatar style="min-width: 32px">
                        <q-icon name="delete_outline" size="18px" />
                      </q-item-section>
                      <q-item-section>Excluir</q-item-section>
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
</template>
