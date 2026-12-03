import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

const SHA = /^[0-9a-f]{7,40}$/i;

export function sameCommit(left, right) {
  if (!SHA.test(left ?? "") || !SHA.test(right ?? "")) return false;
  const a = left.toLowerCase();
  const b = right.toLowerCase();
  return a.startsWith(b) || b.startsWith(a);
}

function indexUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
      !/^\/dev\/[a-z0-9-]+\.json$/i.test(url.pathname)) throw new Error("Expected an HTTPS /dev/<preview>.json URL.");
  return url;
}

export function readPreview(recordUrl, record) {
  const url = indexUrl(recordUrl);
  if (!Number.isInteger(record?.port) || record.port < 1 || record.port > 65535 ||
      typeof record.path !== "string" || !/^\/(?![\\/])/.test(record.path) || record.path.includes("\\") ||
      !SHA.test(record.commit ?? "")) throw new Error("Preview record has an invalid port, path or commit.");
  url.port = String(record.port);
  const target = new URL(record.path, url);
  if (target.origin !== url.origin || target.search) throw new Error("Preview route must stay on the index host.");
  return { target, commit: record.commit, updatedAt: record.updatedAt ?? null };
}

export async function checkPreview(values, get = fetch) {
  const { index, expected, deployed } = values;
  const recordUrl = indexUrl(index);
  const options = { redirect: "error", signal: AbortSignal.timeout(8000) };
  const response = await get(recordUrl, options);
  if (!response.ok) throw new Error("Index returned HTTP " + response.status);
  const preview = readPreview(recordUrl, await response.json());
  const page = await get(preview.target, { ...options, signal: AbortSignal.timeout(8000) });
  const marker = values["html-marker"];
  const htmlMarkerMatched = marker && page.ok ? (await page.text()).includes(marker) : null;
  if (!page.bodyUsed) await page.body?.cancel();
  const versions = [preview.commit, expected, deployed, values.gitCommit].filter((version) => version !== undefined);
  const longest = versions.reduce((a, b) => a.length >= b.length ? a : b);
  const matches = versions.every((version) => sameCommit(longest, version));
  const independent = deployed !== undefined;
  return {
    url: preview.target.href, indexCommit: preview.commit, updatedAt: preview.updatedAt,
    expected: expected ?? null, deployed: deployed ?? null, gitCommit: values.gitCommit ?? null, http: page.status,
    htmlMarkerMatched,
    status: matches && page.ok && (!marker || htmlMarkerMatched) ? independent ? "verified" : "reachable" : "mismatch",
  };
}

async function main() {
  const { values } = parseArgs({ options: {
    index: { type: "string" }, expected: { type: "string" }, deployed: { type: "string" }, "git-ref": { type: "string" }, "html-marker": { type: "string" },
  } });
  if (!values.index || [values.expected, values.deployed].some((sha) => sha !== undefined && !SHA.test(sha)))
    throw new Error("Use --index <https://host/dev/name.json> [--expected <sha>] [--deployed <sha>] [--git-ref <local-ref>] [--html-marker <expected HTML text>].");
  if (values["git-ref"]) {
    if (!/^[a-z0-9][a-z0-9/._-]*$/i.test(values["git-ref"])) throw new Error("Invalid local Git ref.");
    values.gitCommit = execFileSync("git", ["rev-parse", "--verify", values["git-ref"] + "^{commit}"], {
      encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  }
  const result = await checkPreview(values);
  console.log(JSON.stringify(result, null, 2));
  if (result.status === "mismatch") process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
