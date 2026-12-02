<template>
  <details class="engine-settings"><summary>搜索引擎 · {{ enabled.length }} 项已启用</summary>
    <label class="online-suggest"><input type="checkbox" v-model="onlineSuggestions"> 使用在线必应联想</label>
    <small>启用后，输入中尚未提交的关键词也会发送给 Bing。</small>
    <ul><li v-for="(engine,index) in ordered" :key="engine.id">
      <label><input type="checkbox" :checked="isOn(engine.id)" :disabled="isOn(engine.id) && enabled.length===1" @change="toggle(engine.id)"> {{engine.label}}</label>
      <button type="button" :aria-label="`设 ${engine.label} 为默认`" :aria-pressed="engine.id===defaultId" :disabled="!isOn(engine.id)" @click="setDefault(engine.id)">{{ engine.id===defaultId?'默认':'设默认' }}</button>
      <button type="button" :aria-label="`上移 ${engine.label}`" :disabled="!index" @click="move(engine.id,-1)">↑</button>
      <button type="button" :aria-label="`下移 ${engine.label}`" :disabled="index===ordered.length-1" @click="move(engine.id,1)">↓</button>
    </li></ul>
  </details>
</template>
<script setup>
import {useEngines} from '@/searchEngines.js';
const {onlineSuggestions,enabled,ordered,defaultId,toggle,setDefault,move}=useEngines();
const isOn=id=>enabled.value.some(engine=>engine.id===id);
</script>
<style scoped>
.engine-settings summary {cursor:pointer;font-weight:650;padding:.6rem 0}.engine-settings ul{padding:0;list-style:none;display:grid;gap:.3rem}.engine-settings li{display:grid;grid-template-columns:1fr auto auto auto;align-items:center;gap:.2rem}.engine-settings button{border:1px solid var(--card-border);border-radius:.5rem;padding:.4rem;background:var(--summary-bg);color:var(--ink);cursor:pointer}.engine-settings button[aria-pressed=true]{background:var(--highlight-bg);font-weight:bold}.engine-settings button:disabled{opacity:.5}
</style>
