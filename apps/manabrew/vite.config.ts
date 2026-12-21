import path from "path";
import { cpSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { defineConfig } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { lingui } from "@lingui/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import Icons from "unplugin-icons/vite";

const host = process.env.TAURI_DEV_HOST;
const hubApiTarget = process.env.VITE_HUB_API_URL || "https://api.manabrew.app";

// The release flow's authoritative version. `cargo xtask release` bumps this
// manifest plus the mirrors (package.json, src-tauri/tauri.conf.json,
// Cargo.toml) in the same release commit, then tags vX.Y.Z — so the manifest
// always matches the shipped release tag, even if package.json is hand-edited
// out of sync.
const appVersion = (
  JSON.parse(readFileSync(path.resolve(__dirname, "ops/manifest.json"), "utf-8")) as {
    packages: Record<string, string>;
  }
).packages["manabrew"];

const buildCommit =
  process.env.APP_BUILD_COMMIT ||
  execFileSync("git", ["-c", `safe.directory=${__dirname}`, "rev-parse", "HEAD"], {
    cwd: __dirname,
    encoding: "utf8",
  }).trim();
const buildTarget = process.env.APP_BUILD_TARGET || "local-development";
if (!/^[a-f0-9]{40}$/.test(buildCommit) || !/^[a-z][a-z0-9-]{0,63}$/.test(buildTarget)) {
  throw new Error("Invalid APP_BUILD_COMMIT or APP_BUILD_TARGET");
}
const buildId = `${appVersion}-${buildCommit}-${buildTarget}`;

function privateSourceMaps(): Plugin {
  let outputDirectory: string;
  return {
    name: "private-source-maps",
    apply: "build",
    configResolved(config) {
      outputDirectory = path.resolve(config.root, config.build.outDir);
    },
    writeBundle(_options, bundle) {
      // Worker bundles can close before the client bundle is written. Archive
      // maps only after Rollup has written the actual app entry and its maps.
      if (
        !Object.values(bundle).some(
          (entry) =>
            entry.type === "chunk" &&
            entry.isEntry &&
            entry.facadeModuleId != null &&
            path.basename(entry.facadeModuleId) === "index.html",
        )
      )
        return;
      execFileSync(
        process.execPath,
        [
          path.resolve(__dirname, "scripts/faro-sourcemaps.mjs"),
          "extract",
          outputDirectory,
          buildId,
        ],
        { stdio: "inherit" },
      );
    },
  };
}

const COEP = "require-corp";

function crossOriginIsolation(): Plugin {
  return {
    name: "cross-origin-isolation",
    configureServer(server) {
      server.middlewares.use((_req, res, next) => {
        res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
        res.setHeader("Cross-Origin-Embedder-Policy", COEP);
        next();
      });
    },
    configurePreviewServer(server) {
      // Preview runs a built PWA. Without these headers SharedArrayBuffer is
      // missing, so the local Forge-AI game cannot run.
      server.middlewares.use((_req, res, next) => {
        res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
        res.setHeader("Cross-Origin-Embedder-Policy", COEP);
        next();
      });
    },
  };
}

// panelIcons.ts looks icons up by name at runtime, so importing the pack put
// all 4,000+ game-icons (6.4 MB) into the entry chunk. Names only ever come
// from string literals in src/, so ship just the icons those literals name.
function gameIconSubset(): Plugin {
  const moduleId = "\0game-icons-subset";
  return {
    name: "game-icon-subset",
    enforce: "pre",
    resolveId: (id) => (id === "@iconify-json/game-icons" ? moduleId : undefined),
    load(id) {
      if (id !== moduleId) return;
      const pack = JSON.parse(
        readFileSync(
          fileURLToPath(import.meta.resolve("@iconify-json/game-icons/icons.json")),
          "utf8",
        ),
      ) as { icons: Record<string, unknown> };
      const used = new Set<string>();
      const src = path.resolve(__dirname, "src");
      for (const file of readdirSync(src, { recursive: true, encoding: "utf8" })) {
        if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
        const absolute = path.join(src, file);
        this.addWatchFile(absolute);
        for (const [, name] of readFileSync(absolute, "utf8").matchAll(
          /["'`]([a-z0-9][a-z0-9-]*)["'`]/g,
        ))
          if (name in pack.icons) used.add(name);
      }
      const icons = Object.fromEntries([...used].sort().map((name) => [name, pack.icons[name]]));
      return `export const icons = ${JSON.stringify({ ...pack, icons, aliases: {} })};`;
    },
  };
}

function cardGlintAssets(): Plugin {
  const rendererWasm = readFileSync(fileURLToPath(import.meta.resolve("card-glint/renderer.wasm")));
  return {
    name: "card-glint-assets",
    augmentChunkHash: (chunk) =>
      chunk.name === "card-glint"
        ? createHash("sha256").update(rendererWasm).digest("hex")
        : undefined,
    generateBundle(_options, bundle) {
      const packageRoot = fileURLToPath(new URL("../../", import.meta.resolve("card-glint")));
      const rendererChunk = Object.values(bundle).find(
        (output) => output.type === "chunk" && output.name === "card-glint",
      );
      if (rendererChunk) {
        this.emitFile({
          type: "asset",
          fileName: `${path.posix.dirname(rendererChunk.fileName)}/renderer_bg.wasm`,
          source: rendererWasm,
        });
      }
      for (const file of ["LICENSE-MIT", "LICENSE-APACHE", "NOTICE.md", "games/magic/NOTICE.md"]) {
        this.emitFile({
          type: "asset",
          fileName: `card-glint-licenses/${file.replaceAll("/", "-")}`,
          source: readFileSync(path.resolve(packageRoot, file)),
        });
      }
    },
  };
}

function publicAssets(): Plugin {
  let publicDir: string;
  let scannerEnabled: boolean;
  return {
    name: "public-assets",
    apply: (_config, { isPreview }) => !isPreview,
    configResolved(config) {
      publicDir = config.publicDir;
      scannerEnabled = config.env.VITE_COLLECTION_SCANNER_PACK === "enabled";
      if (scannerEnabled) {
        execFileSync(
          process.execPath,
          [path.resolve(__dirname, "scripts/stage-collection-scanner.mjs")],
          { stdio: "inherit" },
        );
      }
    },
    writeBundle({ dir }) {
      if (!dir || !publicDir) return;
      if (!scannerEnabled)
        rmSync(path.join(dir, "collection-scanner"), { recursive: true, force: true });
      const packDir = path.join(publicDir, "collection-scanner");
      const activePack = new Set<string>();
      if (scannerEnabled) {
        const { version } = JSON.parse(readFileSync(path.join(packDir, "manifest.json"), "utf8"));
        activePack.add(path.join(packDir, "manifest.json"));
        activePack.add(path.join(packDir, version));
      }
      cpSync(publicDir, dir, {
        recursive: true,
        dereference: true,
        force: false,
        filter: (source) =>
          (source !== packDir || scannerEnabled) &&
          (path.dirname(source) !== packDir || activePack.has(source)),
      });
    },
  };
}

// Ironsmith is opt-in and its engine is 80 MB. Give its files their own
// folder so the offline package can leave them out (generate-offline-assets).
const assetFileNames = (asset: { originalFileNames: readonly string[] }) =>
  asset.originalFileNames.some((name) => name.includes("node_modules/ironsmith-wasm/"))
    ? "assets/ironsmith/[name]-[hash][extname]"
    : "assets/[name]-[hash][extname]";

export default defineConfig({
  plugins: [
    react({
      babel: {
        plugins: ["@lingui/babel-plugin-lingui-macro"],
      },
    }),
    lingui(),
    tailwindcss(),
    Icons({
      compiler: "raw",
    }),
    gameIconSubset(),
    crossOriginIsolation(),
    cardGlintAssets(),
    privateSourceMaps(),
    publicAssets(),
  ],
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // The client shares the Forge seat and card-selection modules with the
      // published @manabrew/forge-wasm package rather than keeping a copy.
      "@forge-wasm": path.resolve(__dirname, "./packages/forge-wasm"),
    },
  },
  clearScreen: false,
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_BUILD_ID__: JSON.stringify(buildId),
    __APP_BUILD_TARGET__: JSON.stringify(buildTarget),
  },
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: {
      useFsEvents: false,
      usePolling: true,
      interval: 750,
      ignored: [
        "**/.logs/**",
        "**/forge/**",
        "**/forge-harness/**",
        "**/manabrew-rs/**",
        "**/node_modules/**",
        "**/parity_decks/**",
        "**/src-tauri/**",
        "**/target/**",
        "**/website/**",
      ],
    },
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": COEP,
    },
    proxy: {
      "/hub-api": {
        target: hubApiTarget,
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/hub-api/, ""),
      },
      "/spellbook-api": {
        target: "https://backend.commanderspellbook.com",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/spellbook-api/, ""),
      },
      "/edhrec-api": {
        target: "https://json.edhrec.com",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/edhrec-api/, "/pages"),
      },
      "/cubecobra-download": {
        target: "https://cubecobra.com",
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on("proxyRes", (proxyRes) => {
            delete proxyRes.headers["set-cookie"];
          });
        },
        rewrite: (p) => p.replace(/^\/cubecobra-download/, ""),
      },
      "/scryfall-symbols": {
        target: "https://svgs.scryfall.io",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/scryfall-symbols/, "/card-symbols"),
      },
    },
  },
  worker: {
    format: "es",
    rollupOptions: {
      output: {
        chunkFileNames: "assets/worker-[name]-[hash].js",
        assetFileNames,
      },
    },
  },
  optimizeDeps: {
    exclude: ["@/wasm/wasm", "ironsmith-wasm", "card-glint", "@jsquash/webp"],
  },
  assetsInclude: ["**/*.wasm"],
  build: {
    copyPublicDir: false,
    target: "esnext",
    sourcemap: "hidden",
    rollupOptions: {
      output: {
        assetFileNames,
        manualChunks: (id) =>
          id.replaceAll("\\", "/").includes("/node_modules/card-glint/") ? "card-glint" : undefined,
        chunkFileNames: (chunk) =>
          chunk.name === "card-glint"
            ? "assets/card-glint-[hash]/index.js"
            : "assets/[name]-[hash].js",
      },
    },
  },
});
