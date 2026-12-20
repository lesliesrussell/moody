import { mkdir } from "node:fs/promises";

if (process.platform !== "darwin") throw new Error("Moody currently targets macOS.");
await mkdir(".native", { recursive: true });
const architecture = process.arch === "arm64" ? "arm64" : "x86_64";
const build = Bun.spawn([
  "/usr/bin/swiftc", "-target", `${architecture}-apple-macosx14.0`,
  "-module-cache-path", ".native/modules", "-O", "native/color-picker.swift", "-o", ".native/color-picker",
], {
  stdout: "inherit", stderr: "inherit",
});
const status = await build.exited;
if (status !== 0) process.exit(status);
const icon = Bun.spawn(["/usr/bin/swift", "-module-cache-path", ".native/modules", "native/icon.swift", ".native/icon.iconset"], {
  stdout: "inherit", stderr: "inherit",
});
const iconStatus = await icon.exited;
if (iconStatus !== 0) process.exit(iconStatus);

for (const [source, output] of [
  ["src/mcp/index.ts", "index.js"],
  ["scripts/install-skill.ts", "install-skill.js"],
]) {
  const bundle = await Bun.build({
    entrypoints: [source], target: "bun", outdir: ".native/moody-mcp", naming: output,
  });
  if (!bundle.success) {
    for (const log of bundle.logs) console.error(log);
    process.exit(1);
  }
}
