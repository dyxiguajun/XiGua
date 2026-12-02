import { pathToFileURL } from "node:url";
import { RequestError } from "./store.mjs";

const labels = { window: "处理窗口", due: "到期处理", grace: "宽限结束", expiry: "失效" };

function minimize(document) {
  return { format: document.format, items: document.items.map((item) => ({
    ...item, notes: "", source: "", missing: "", amount: null, url: null,
  })) };
}

export async function createTimeline(modulePath, store) {
  const progress = modulePath ? await import(pathToFileURL(modulePath)) : null;
  return {
    import(document) {
      if (!progress) throw new RequestError(503, "未配置 Progress 周期引擎");
      let parsed;
      try { parsed = minimize(progress.readLifecycleImport(document)); }
      catch { throw new RequestError(422, "Progress 导出文件格式有误"); }
      store.saveProgress(parsed);
      return { count: parsed.items.length };
    },
    events(now) {
      if (!progress) return { status: "disabled", events: [] };
      const document = store.progressImport();
      if (!document) return { status: "ready", events: [] };
      const book = progress.newLifecycleBook();
      progress.applyLifecycle(book, { action: "import", document }, now);
      const grouped = Map.groupBy(book.occurrences, (occurrence) => occurrence.itemId);
      return { status: "connected", events: book.items.flatMap((item) =>
        progress.lifecycleTimeline(item, grouped.get(item.id) ?? [], progress.localDay(now, item.timezone), 90)
          .map(({ occurrence, kind, date }) => ({
            id: occurrence.id + "-" + kind, title: item.name, kind: labels[kind], day: date, timezone: item.timezone,
            source: "Progress 导出", verification: item.verification,
          }))) };
    },
  };
}
