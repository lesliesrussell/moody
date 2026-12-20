import { mkdir } from "node:fs/promises";

if (process.platform !== "darwin") throw new Error("Moody currently targets macOS.");
await mkdir(".native", { recursive: true });
const build = Bun.spawn(["/usr/bin/swiftc", "-module-cache-path", ".native/modules", "-O", "native/color-picker.swift", "-o", ".native/color-picker"], {
  stdout: "inherit", stderr: "inherit",
});
const status = await build.exited;
if (status !== 0) process.exit(status);
const icon = Bun.spawn(["/usr/bin/swift", "-module-cache-path", ".native/modules", "native/icon.swift", ".native/icon.iconset"], {
  stdout: "inherit", stderr: "inherit",
});
process.exit(await icon.exited);
