import type { ElectrobunConfig } from "electrobun";
import project from "./package.json";

export default {
  app: { name: "Moody", identifier: "studio.moody.board", version: project.version },
  build: {
    mac: {
      icons: ".native/icon.iconset",
      bundleMode: "expanded",
      createDmg: false,
      codesign: process.env.MOODY_SIGN_RELEASE === "1",
      notarize: process.env.MOODY_SIGN_RELEASE === "1",
    },
    mainProcess: "bun",
    bun: { entrypoint: "src/main/index.ts" },
    views: { board: { entrypoint: "src/view/index.ts" } },
    copy: {
      "src/view/index.html": "views/board/index.html",
      "src/view/style.css": "views/board/style.css",
      "src/view/images": "views/board/images",
      "node_modules/lucide-static/font/lucide.woff2": "views/board/lucide.woff2",
      "node_modules/playwright-core": "vendor/playwright-core",
      ".native/moody-mcp/index.js": "moody-mcp/index.js",
      ".native/moody-mcp/install-skill.js": "moody-mcp/install-skill.js",
      "scripts/moody-mcp": "moody-mcp/moody-mcp",
      "skills/moody/SKILL.md": "skills/moody/SKILL.md",
      ".native/color-picker": "moody-native/color-picker",
    },
  },
  release: { updateAuthority: "external" },
} satisfies ElectrobunConfig;
