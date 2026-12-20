import type { ElectrobunConfig } from "electrobun";

export default {
  app: { name: "Moody", identifier: "studio.moody.board", version: "0.1.0" },
  build: {
    mac: { icons: ".native/icon.iconset" },
    mainProcess: "bun",
    bun: { entrypoint: "src/main/index.ts" },
    views: { board: { entrypoint: "src/view/index.ts" } },
    copy: {
      "src/view/index.html": "views/board/index.html",
      "src/view/style.css": "views/board/style.css",
      "src/view/images": "views/board/images",
      "node_modules/lucide-static/font/lucide.woff2": "views/board/lucide.woff2",
      "node_modules/playwright-core": "vendor/playwright-core",
      ".native/color-picker": "moody-native/color-picker",
    },
  },
} satisfies ElectrobunConfig;
