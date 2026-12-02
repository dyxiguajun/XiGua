import { fileURLToPath, URL } from "node:url";
import { readFile } from "node:fs/promises";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { parse } from "smol-toml";
import { readProjects } from "./src/projects.js";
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
      "<h1>" + escapeHtml(profile.name) + "</h1>",
      "<p>" + escapeHtml(profile.description) + "</p>",
      '<nav aria-label="常用链接"><ul>' + links.join("") + "</ul></nav>",
      "</main>",
    ].join("");
    return html.replace("<!-- home-summary -->", () => summary);
  },
};

const sharedUiPath = new URL("../xigua/static/ui.css", import.meta.url);
const sharedUi = {
  name: "xigua-shared-ui",
  configureServer(server) {
    server.middlewares.use("/assets/ui.css", async (_request, response, next) => {
      try {
        response.setHeader("Content-Type", "text/css; charset=utf-8");
        response.end(await readFile(sharedUiPath));
      } catch (error) {
        next(error);
      }
    });
  },
  async generateBundle() {
    this.emitFile({ type: "asset", fileName: "assets/ui.css", source: await readFile(sharedUiPath) });
  },
};

const siteConfigPath = fileURLToPath(new URL("../xigua.toml", import.meta.url));
const projectModuleId = "\0virtual:xigua-projects";
const projectCatalogue = {
  name: "xigua-project-catalogue",
  resolveId(id) {
    if (id === "virtual:xigua-projects") return projectModuleId;
  },
  async load(id) {
    if (id !== projectModuleId) return;
    this.addWatchFile(siteConfigPath);
    const site = parse(await readFile(siteConfigPath, "utf8"));
    return `export default ${JSON.stringify(readProjects(site.projects))};`;
  },
};

export default defineConfig({
  base: "./",
  plugins: [vue(), homepageSummary, sharedUi, projectCatalogue],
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
