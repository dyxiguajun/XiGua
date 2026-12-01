<template>
  <section class="review" aria-labelledby="wallpaper-review-title" :aria-busy="busy">
    <h3 id="wallpaper-review-title">壁纸审核</h3>
    <label class="sensitive-option">
      <input v-model="allowSensitive" type="checkbox" :disabled="!available && !allowSensitive" />
      <span>允许敏感（NSFW）壁纸</span>
    </label>
    <p>开启后，已审核的敏感壁纸仅在当前管理员页面参与轮换。</p>
    <template v-if="available">
      <div class="review-actions">
        <select v-model="pool" class="xigua-control" aria-label="待审壁纸来源" :disabled="busy">
          <option value="coast">Wikimedia Commons</option>
          <option value="loli">LoliAPI · 预览</option>
        </select>
        <button class="xigua-control" type="button" :disabled="busy" @click="loadCandidate">载入待审图片</button>
      </div>
      <p>待审图片可能包含敏感内容。请确认构图、内容和逐图授权后再入库。</p>
      <figure v-if="candidate">
        <img :src="candidate.preview" :alt="candidate.title" />
        <figcaption>
          <a :href="candidate.source" target="_blank" rel="noopener noreferrer">{{ candidate.title }}</a>
          <template v-if="candidate.author"> · {{ candidate.author }} ·
            <a :href="candidate.licenseUrl" target="_blank" rel="noopener noreferrer">{{ candidate.license }}</a>
          </template>
        </figcaption>
        <p v-if="candidate.pool !== 'coast'">此来源缺少逐图转载许可，只供预览。</p>
        <div class="review-actions">
          <template v-if="candidate.pool === 'coast'">
            <button class="xigua-control" type="button" :disabled="busy" @click="save(candidate, 'public')">批准公开</button>
            <button class="xigua-control" type="button" :disabled="busy" @click="save(candidate, 'sensitive')">标为敏感</button>
          </template>
          <button class="xigua-control" type="button" :disabled="busy" @click="clearCandidate">跳过</button>
        </div>
      </figure>
      <details v-if="reviews.length">
        <summary>已审核（{{ reviews.length }}）</summary>
        <ul>
          <li v-for="item in reviews" :key="item.id">
            <span>{{ item.title }} · {{ item.audience === "sensitive" ? "敏感" : "公开" }}</span>
            <button class="xigua-control" type="button" :disabled="busy" @click="save(item, 'remove')">撤下</button>
          </li>
        </ul>
      </details>
    </template>
    <p v-if="message" role="status">{{ message }}</p>
  </section>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { wallpaperCandidates, wallpaperDigest, wallpaperRequest } from "@/wallpapers.js";

const allowSensitive = defineModel({ type: Boolean, required: true });
const emit = defineEmits(["review-change"]);
const available = ref(false);
const busy = ref(false);
const message = ref("");
const pool = ref("coast");
const candidate = ref(null);
const reviews = ref([]);
const session = new AbortController();
const maxBytes = 6 * 1024 * 1024;
const endpoint = "./api/wallpapers/review";
let previousId = null;

function clearCandidate() {
  if (candidate.value) URL.revokeObjectURL(candidate.value.preview);
  candidate.value = null;
}

async function readLibrary() {
  const signal = AbortSignal.any([session.signal, AbortSignal.timeout(5000)]);
  const response = await fetch(endpoint, { cache: "no-store", signal });
  if (!response.ok) throw new Error();
  const { enabled, items } = await response.json();
  available.value = enabled === true;
  reviews.value = Array.isArray(items) ? items : [];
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
    const options = await wallpaperCandidates(pool.value, layout, "light", previousId, signal);
    for (const option of options) {
      const response = await wallpaperRequest(option.url, signal);
      if (!response.ok || !/^image\/(?:webp|jpeg|png|avif)(?:;|$)/i.test(response.headers.get("content-type") ?? "")
          || Number(response.headers.get("content-length")) > maxBytes) {
        await response.body?.cancel();
        continue;
      }
      const blob = await response.blob();
      if (!blob.size || blob.size > maxBytes) continue;
      const id = await wallpaperDigest(blob);
      if (signal.aborted) return;
      previousId = option.id;
      candidate.value = { ...option, id, layout: option.nativeLayout === false ? (layout === "pc" ? "pe" : "pc") : layout, preview: URL.createObjectURL(blob) };
      return;
    }
    message.value = "没有可预览的候选。";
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
    await readLibrary();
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
.sensitive-option, .review-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45rem; }
.sensitive-option input { accent-color: var(--ink-soft); }
.sensitive-option input:focus-visible, summary:focus-visible { outline: 2px solid var(--xigua-focus-ring); outline-offset: 3px; }
.review img { width: 100%; max-height: 15rem; object-fit: contain; border-radius: var(--xigua-control-radius); }
.review button, .review select {
  max-width: 100%;
  padding-inline: 0.6rem;
  border: 1px solid var(--card-border);
  color: inherit;
  background: var(--summary-bg);
  font: inherit;
  font-size: 0.87rem;
}
.review button:enabled, summary { cursor: pointer; }
.review button:enabled:hover { background: var(--card-hover-bg); }
.review button:disabled, .review select:disabled { opacity: 0.65; }
.review a { text-decoration: underline; text-underline-offset: 0.15em; }
.review ul { display: grid; gap: 0.35rem; margin: 0.35rem 0 0; padding: 0; list-style: none; }
.review li { display: flex; gap: 0.4rem; justify-content: space-between; align-items: center; overflow-wrap: anywhere; }
.review li button { flex: none; }
</style>