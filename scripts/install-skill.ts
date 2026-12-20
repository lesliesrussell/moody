import { copyFile, mkdir } from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../skills/moody/SKILL.md", import.meta.url));
const roots = [join(homedir(), ".agents", "skills"), join(homedir(), ".claude", "skills"),
  join(process.env.HERMES_HOME ?? join(homedir(), ".hermes"), "skills")];

for (const root of roots) {
  const directory = join(root, "moody");
  await mkdir(directory, { recursive: true });
  const target = join(directory, "SKILL.md");
  try {
    await copyFile(source, target, constants.COPYFILE_EXCL);
    console.log(`Installed ${target}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    console.log(`Existing skill at ${target}`);
  }
}
