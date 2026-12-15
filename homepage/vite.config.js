import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import profile from "./src/assets/profile.json" with { type: "json" };
import siteLinks from "./src/assets/siteLinks.json" with { type: "json" };

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value) => value.replace(/[&<>"']/g, (character) => entities[character]);

const homepageSummary = {
  name: "xigua-homepage-summary",
  transformIndexHtml(html) {
    const links = siteLinks.map(({ link, name }) =>
      '<li><a href="' + escapeHtml(link) + '">' + escapeHtml(name) + "</a></li>",
    );
    const summary = [
      '<main class="home-summary">',
      "<h1>" + escapeHtml(profile.name + " " + profile.author) + "</h1>",
      "<p>" + escapeHtml(profile.description) + "</p>",
      '<nav aria-label="网站列表"><ul>' + links.join("") + "</ul></nav>",
      "</main>",
    ].join("");
    return html.replace("<!-- home-summary -->", () => summary);
  },
};

// Use the same relative asset tree as the blog, including the credits page’s links.
const sharedRoot = new URL("../xigua/static/", import.meta.url);
const sharedFiles = new Map([
  ["ui.css", new URL("ui.css", sharedRoot)],
  ["xigua-favicon.png", new URL("../static/assets/xigua-favicon.png", import.meta.url)],
  ["xigua-portrait.webp", new URL("../static/assets/xigua-portrait.webp", import.meta.url)],
]);
for (const [directory, allowed] of [
  ["noto-sans-sc-v41", /^(?:OFL[.]txt|font[.]css|subset-[0-9]{3}[.]woff2)$/],
  ["xigua-art", /^[a-zA-Z0-9-]+[.](?:css|html|js|json|txt|webp|woff2)$/],
]) {
  for (const name of readdirSync(new URL(`${directory}/`, sharedRoot))) {
    const path = `${directory}/${name}`;
    if (allowed.test(name)) sharedFiles.set(path, new URL(path, sharedRoot));
  }
}

const mimeTypes = {
  css: "text/css", html: "text/html; charset=utf-8", js: "text/javascript", json: "application/json",
  png: "image/png", txt: "text/plain; charset=utf-8", webp: "image/webp", woff2: "font/woff2",
};
const sharedUi = {
  name: "xigua-shared-ui",
  configureServer(server) {
    server.middlewares.use(`${server.config.base}assets`, async (request, response, next) => {
      const path = request.url.split("?", 1)[0].slice(1);
      const file = sharedFiles.get(path);
      if (!file) return next();
      try {
        const content = await readFile(file);
        response.setHeader("Content-Type", mimeTypes[path.split(".").at(-1)]);
        response.end(content);
      } catch (error) {
        next(error);
      }
    });
  },
  async generateBundle() {
    await Promise.all([...sharedFiles].map(async ([path, file]) => {
      this.addWatchFile(fileURLToPath(file));
      this.emitFile({ type: "asset", fileName: `assets/${path}`, source: await readFile(file) });
    }));
  },
};

export default defineConfig({
  base: "./",
  plugins: [vue(), homepageSummary, sharedUi],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    fs: {
      allow: [fileURLToPath(new URL("../", import.meta.url))],
    },
  },
  build: {
    assetsDir: "homepage-assets",
  },
});
