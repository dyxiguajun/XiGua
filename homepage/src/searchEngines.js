import { computed, ref } from 'vue';
import { createGlobalState, useStorage } from '@vueuse/core';
import modules from './assets/homeModules.json';

// Fixed GET targets keep typed text on this device until the user submits.
const definitions = [
  ['duckduckgo','DuckDuckGo','https://duckduckgo.com/','q'],
  ['google','Google','https://www.google.com/search','q'],
  ['bing','Bing','https://www.bing.com/search','q'],
  ['baidu','百度','https://www.baidu.com/s','wd'],
  ['brave','Brave','https://search.brave.com/search','q'],
  ['github','GitHub','https://github.com/search','q'],
  ['bilibili','哔哩哔哩','https://search.bilibili.com/all','keyword'],
  ['youtube','YouTube','https://www.youtube.com/results','search_query'],
  ['wikipedia','Wikipedia','https://zh.wikipedia.org/w/index.php','search'],
  ['blog','站内文章','./blog/','q'],['projects','站内项目','#projects','q'],
];
try {
  const url = new URL(modules.search?.searxng);
  if(url.protocol==='https:' && !url.search && !url.hash && !url.username && !url.password)
    definitions.push(['searxng','SearXNG',url.href,'q']);
} catch { /* Optional deployment-specific provider. */ }
export const engines = definitions.map(([id,label,action,parameter])=>({id,label,action,parameter,icon:`./search-icons/${id}.svg`}));
export const useEngines = createGlobalState(()=>{
  const preferences=useStorage('xigua-search-preferences-v1',{order:[],hidden:[],defaultId:''});
  const legacy=useStorage('xigua-search-provider','');
  const onlineSuggestions=useStorage('xigua-bing-suggestions', false);
  const ordered=computed(()=>{
    const stored=Array.isArray(preferences.value?.order)?preferences.value.order:[];
    return [...new Set([...stored,...engines.map(e=>e.id)])].map(id=>engines.find(e=>e.id===id)).filter(Boolean);
  });
  const enabled=computed(()=>{
    const hidden=Array.isArray(preferences.value?.hidden)?preferences.value.hidden:[];
    const result=ordered.value.filter(e=>!hidden.includes(e.id));
    return result.length?result:[ordered.value[0]];
  });
  const defaultId=computed(()=>enabled.value.find(e=>e.id===(preferences.value?.defaultId || (legacy.value && legacy.value !== 'duckduckgo' ? legacy.value : 'bing')))?.id||enabled.value[0].id);
  const selected=ref(defaultId.value);
  const provider=computed(()=>enabled.value.find(e=>e.id===selected.value)||enabled.value.find(e=>e.id===defaultId.value));
  function update(patch){ preferences.value={...preferences.value,...patch}; }
  function move(id,delta){ const order=ordered.value.map(e=>e.id), i=order.indexOf(id),j=i+delta;
    if(j<0||j>=order.length)return; [order[i],order[j]]=[order[j],order[i]];update({order}); }
  function setDefault(id){ if(enabled.value.some(e=>e.id===id)){update({defaultId:id}); selected.value=id;} }
  function toggle(id){ const visible=new Set(enabled.value.map(e=>e.id));
    if(visible.has(id)&&visible.size===1)return;
    if(visible.has(id))visible.delete(id);else visible.add(id);
    update({hidden:ordered.value.filter(e=>!visible.has(e.id)).map(e=>e.id)});
  }
  return {onlineSuggestions,ordered,enabled,provider,selected,defaultId,move,setDefault,toggle};
});
