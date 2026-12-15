import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Two outputs:
//  - default ("production"): app.js + app.css + index.html into ../docpack/static, served by
//    docpack/server.py. Fixed file names (no hashes) so the Python server needs no manifest.
//  - "--mode preview": one self-contained HTML file with mock data (no server needed),
//    used to review the design. Mock code is stripped from the production bundle.
export default defineConfig(({ mode }) => {
  const preview = mode === "preview";
  return {
    plugins: [react(), ...(preview ? [viteSingleFile()] : [])],
    resolve: {
      alias: {
        "@aadi-ui/core/styles.css": r("./vendor/lib/core/styles.css"),
        "@aadi-ui/core": r("./vendor/lib/core/index.ts"),
        "@lib/core/styles.css": r("./vendor/lib/core/styles.css"),
        "@lib/core": r("./vendor/lib/core/index.ts"),
        "@lib/react": r("./src/lib-react.ts"),
      },
      dedupe: ["react", "react-dom"],
    },
    base: "/",
    build: preview
      ? { outDir: "dist-preview", emptyOutDir: true, assetsInlineLimit: 100_000_000 }
      : {
          outDir: "../docpack/static",
          emptyOutDir: true,
          target: "es2022",
          cssCodeSplit: false,
          modulePreload: false,
          // React + motion dominate; one local file is fine for a localhost app.
          chunkSizeWarningLimit: 700,
          rollupOptions: {
            output: {
              entryFileNames: "app.js",
              chunkFileNames: "app-[name].js",
              assetFileNames: "app.[ext]",
              inlineDynamicImports: true,
            },
          },
        },
  };
});
