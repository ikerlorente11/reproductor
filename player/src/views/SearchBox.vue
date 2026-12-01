<template>
  <div class="rp-searchbox">
    <i class="rp-i rp-i-search" aria-hidden="true"></i>
    <input ref="input" :value="modelValue" type="search" enterkeyhint="search" autocomplete="off" spellcheck="false" :placeholder="placeholder"
           :aria-label="label" @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
           @keydown.enter="emit('enter')" @keydown.esc="clear" @focus="emit('focus')" @click="emit('focus')" @blur="emit('blur')" />
    <button v-if="modelValue" class="rp-searchbox-clear" type="button" aria-label="Borrar lo escrito" @click="clear">
      <i class="rp-i rp-i-close" aria-hidden="true"></i>
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'

/** The search's box: big, with its magnifier inside and a ✕ that empties it (and leaves the cursor in it). */
withDefaults(defineProps<{ modelValue: string; placeholder?: string; label?: string }>(),
             { placeholder: '¿Qué quieres escuchar?', label: 'Buscar' })
const emit = defineEmits<{ 'update:modelValue': [string]; enter: []; clear: []; focus: []; blur: [] }>()
const input = ref<HTMLInputElement>()
function clear() {
  emit('update:modelValue', '')
  emit('clear')
  input.value?.focus()
}
defineExpose({ focus: () => input.value?.focus(), blur: () => input.value?.blur() })
</script>
