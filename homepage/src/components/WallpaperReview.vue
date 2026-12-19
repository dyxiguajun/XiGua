<template>
  <section class="review" aria-labelledby="wallpaper-review-title" :aria-busy="busy" data-settings-row-transitions>
    <MotionRow>
      <h3 id="wallpaper-review-title">壁纸审核</h3>
    </MotionRow>
    <MotionRow>
      <label class="sensitive-option">
        <input v-model="allowSensitive" type="checkbox" :disabled="!available && !allowSensitive" />
        <span>允许敏感（NSFW）壁纸</span>
      </label>
    </MotionRow>
    <MotionRow>
      <p>开启后，已审核的敏感壁纸仅在当前管理员页面参与轮换。</p>
    </MotionRow>
    <template v-if="available">
      <MotionRow>
        <div class="review-stack">
          <select v-model="pool" class="xigua-control" aria-label="待审壁纸来源" :disabled="busy">
            <option value="coast">Wikimedia Commons</option>
            <option value="loli">LoliAPI · 预览</option>
          </select>
          <button class="xigua-control" type="button" :disabled="busy" @click="loadCandidate">载入待审图片</button>
        </div>
      </MotionRow>
      <MotionRow>
        <p>待审图片可能包含敏感内容。请确认构图、内容和逐图授权后再入库。</p>
      </MotionRow>
      <Transition name="settings-row-slide" @before-leave="prepareSettingsRowExit">
        <MotionRow v-if="candidate">
          <figure>
            <img :src="candidate.preview" :alt="candidate.title" />
            <figcaption>
              <a :href="candidate.source" target="_blank" rel="noopener noreferrer">{{ candidate.title }}</a>
              <template v-if="candidate.author"> · {{ candidate.author }} ·
                <a :href="candidate.licenseUrl" target="_blank" rel="noopener noreferrer">{{ candidate.license }}</a>
              </template>
            </figcaption>
            <p v-if="candidate.pool !== 'coast'">此来源缺少逐图转载许可，只供预览。</p>
            <div class="review-stack">
              <div v-if="candidate.pool === 'coast'" class="review-pair">
                <button class="xigua-control" type="button" :disabled="busy" @click="save(candidate, 'public')">批准公开</button>
                <button class="xigua-control" type="button" :disabled="busy" @click="save(candidate, 'sensitive')">标为敏感</button>
              </div>
              <button class="xigua-control" type="button" :disabled="busy" @click="clearCandidate">跳过</button>
            </div>
          </figure>
        </MotionRow>
      </Transition>
      <details v-if="reviews.length" ref="history" @toggle="historyOpen = $event.target.open">
        <summary><MotionRow as="span">已审核（{{ reviews.length }}）</MotionRow></summary>
        <TransitionGroup v-if="historyOpen" tag="ul" name="settings-row-slide" class="review-history-list"
          data-settings-row-transitions appear @before-leave="prepareSettingsRowExit">
          <li v-for="item in reviews" :key="item.id" :data-review-id="item.id">
            <MotionRow class="review-history-item">
              <div class="review-history-row">
                <span>{{ item.title }} · {{ item.audience === "sensitive" ? "敏感" : "公开" }}</span>
                <button v-if="confirmRemoveId !== item.id" class="xigua-control remove-wallpaper" type="button" :disabled="busy" @click="confirmRemoveId = item.id">撤下</button>
              </div>
              <div v-if="confirmRemoveId === item.id" class="review-pair">
                <button class="xigua-control" type="button" :disabled="busy" @click="confirmRemoveId = ''">取消</button>
                <button class="xigua-control danger-wallpaper" type="button" :disabled="busy" @click="save(item, 'remove')">确认撤下</button>
              </div>
            </MotionRow>
          </li>
        </TransitionGroup>
      </details>
    </template>
    <p v-if="message" role="status">{{ message }}</p>
  </section>
</template>

<script setup>
import MotionRow from "@/components/SettingsMotionRow.vue";
import { dropDeletedSettingsRow, prepareSettingsRowExit } from "@/settingsRowMotion.js";
import { onBeforeUnmount, onMounted, ref } from "vue";
import { decodeWallpaper, wallpaperCandidates, wallpaperDigest } from "@/wallpapers.js";

const allowSensitive = defineModel({ type: Boolean, required: true });
const emit = defineEmits(["review-change"]);
const available = ref(false);
const busy = ref(false);
const message = ref("");
const pool = ref("coast");
const candidate = ref(null);
const reviews = ref([]);
const history = ref(null);
const historyOpen = ref(false);
const confirmRemoveId = ref("");
const session = new AbortController();
const endpoint = "./api/wallpapers/review";
let previousId = null;

function clearCandidate() {
  if (candidate.value) URL.revokeObjectURL(candidate.value.preview);
  candidate.value = null;
}

async function readLibrary(removedId) {
  const signal = AbortSignal.any([session.signal, AbortSignal.timeout(5000)]);
  const response = await fetch(endpoint, { cache: "no-store", signal });
  if (!response.ok) throw new Error();
  const { enabled, items } = await response.json();
  available.value = enabled === true;
  const updated = Array.isArray(items) ? items : [];
  if (removedId && !updated.some(item => item.id === removedId)) {
    const row = history.value?.querySelector(`[data-review-id="${CSS.escape(removedId)}"]`);
    if (row && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      row.style.blockSize = `${row.getBoundingClientRect().height}px`;
      dropDeletedSettingsRow(row);
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  }
  confirmRemoveId.value = "";
  reviews.value = updated;
}

onMounted(async () => {
  try {
    await readLibrary();
    if (!available.value) {
      allowSensitive.value = false;
      message.value = "审核库暂未配置。";
    }
  } catch {
    if (session.signal.aborted) return;
    allowSensitive.value = false;
    message.value = "暂时无法读取审核库。";
  }
});
onBeforeUnmount(() => {
  session.abort();
  clearCandidate();
});

async function loadCandidate() {
  clearCandidate();
  busy.value = true;
  message.value = "";
  const layout = matchMedia("(orientation: portrait)").matches ? "pe" : "pc";
  const signal = AbortSignal.any([session.signal, AbortSignal.timeout(8000)]);
  try {
    const options = await wallpaperCandidates(pool.value, layout, previousId, signal);
    for (const option of options) {
      const decoded = await decodeWallpaper(option, signal).catch(() => undefined);
      if (!decoded) continue;
      const { bitmap, blob } = decoded;
      const nativeLayout = bitmap.height > bitmap.width ? "pe" : "pc";
      bitmap.close();
      const id = await wallpaperDigest(blob);
      if (signal.aborted) return;
      previousId = option.id;
      candidate.value = { ...option, id, layout: nativeLayout, preview: URL.createObjectURL(blob) };
      return;
    }
    message.value = "没有找到达到 1080p 清晰度要求的候选。";
  } catch {
    if (!session.signal.aborted) message.value = "候选图片暂时无法读取。";
  } finally {
    busy.value = false;
  }
}

async function save(item, audience) {
  busy.value = true;
  message.value = "";
  const { id, url, source, title, author, license, licenseUrl, layout } = item;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(audience === "remove" ? { id, audience }
        : { id, url, source, title, author, license, licenseUrl, layout, audience }),
      signal: AbortSignal.any([session.signal, AbortSignal.timeout(8000)]),
    });
    if (response.status === 400) {
      message.value = "未保存。请核对图像来源、署名、许可或审核库容量。";
      return;
    }
    if (!response.ok) throw new Error();
    clearCandidate();
    emit("review-change");
    message.value = audience === "remove" ? "壁纸已撤下。" : "审核已保存。";
    await readLibrary(audience === "remove" ? id : undefined);
  } catch {
    if (!session.signal.aborted && !message.value) message.value = "暂时无法保存，请重新查看审核库。";
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.review, figure { display: grid; gap: 0.55rem; margin: 0; min-width: 0; }
.review { padding-block: 0.65rem; border-block-end: 1px solid var(--card-border); }
.review p, figcaption { margin: 0; color: var(--ink-soft); font-size: 0.87rem; }
.sensitive-option { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45rem; }
.review-stack { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.5rem; }
.review-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.5rem; }
@media (max-width: 20rem) { .review-pair { grid-template-columns: minmax(0, 1fr); } }
.sensitive-option input { accent-color: var(--ink-soft); }
.sensitive-option input:focus-visible, summary:focus-visible { outline: 2px solid var(--xigua-focus-ring); outline-offset: 3px; }
.review img { width: 100%; max-height: 15rem; object-fit: contain; border-radius: var(--xigua-radius-inner); }
.review button, .review select {
  width: 100%;
  min-height: var(--xigua-touch-size);
  max-width: 100%;
  padding-inline: 1rem;
  border: 1px solid var(--card-border);
  border-radius: var(--xigua-radius-pill);
  color: inherit;
  background: var(--summary-bg);
  font: inherit;
  font-size: 0.87rem;
}
.review button:enabled, summary { cursor: pointer; }
.review button:enabled:hover { background: var(--card-hover-bg); }
.review button:disabled, .review select:disabled { opacity: 0.65; }
.review a { text-decoration: underline; text-underline-offset: 0.15em; }
.review ul { display: grid; gap: 0.45rem; margin: 0.35rem 0 0; padding: 0; list-style: none; }
.review-history-item { display: grid; gap: 0.45rem; }
.review-history-row { display: flex; gap: 0.5rem; justify-content: space-between; align-items: center; overflow-wrap: anywhere; }
.review-history-row button { flex: none; width: auto; padding-inline: 1rem; }
.danger-wallpaper { color: light-dark(#8c2b35, #ffb9ba); font-weight: 650; }
</style>
