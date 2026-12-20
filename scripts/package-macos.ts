import { mkdir, mkdtemp, readdir, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import project from "../package.json";

if (process.platform !== "darwin" || !["arm64", "x64"].includes(process.arch)) {
  throw new Error("Build Moody on a Mac with the target architecture.");
}
const repository = process.env.MOODY_GITHUB_REPOSITORY;
if (repository && !/^[a-z\d-]+\/[a-z\d_.-]+$/i.test(repository)) {
  throw new Error("MOODY_GITHUB_REPOSITORY must be an owner/repo pair.");
}
const arch = process.arch;
const app = resolve(`build/stable-macos-${arch}/Moody.app`);
const directory = resolve("artifacts/homebrew");
const filename = `Moody-${project.version}-macos-${arch}.zip`;
const archive = join(directory, filename);
const signed = process.env.MOODY_SIGN_RELEASE === "1";
async function run(args: string[]) {
  const proc = Bun.spawn(args, { stdout: "inherit", stderr: "inherit" });
  if (await proc.exited !== 0) throw new Error(`Failed: ${args[0]} ${args[1]}`);
}

await mkdir(directory, { recursive: true });
if (!await Bun.file(join(app, "Contents/Info.plist")).exists()) {
  throw new Error(`Expected the stable Electrobun bundle at ${app}.`);
}

// Sign only the packaged copy. Electrobun owns Developer ID signing when enabled.
const temporary = await mkdtemp(join(tmpdir(), "moody-package-"));
const staged = join(temporary, "Moody.app");
const pending = join(directory, `.${crypto.randomUUID()}.zip`);
try {
  await run(["/usr/bin/ditto", app, staged]);
  if (!signed) {
    const macos = join(staged, "Contents/MacOS");
    const executables = (await readdir(macos, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name !== "launcher")
      .map((entry) => join(macos, entry.name));
    const resources = join(staged, "Contents/Resources");
    for (const binary of [...executables, join(resources, "uninstall"), join(resources, "app/moody-native/color-picker")]) {
      if (await Bun.file(binary).exists()) {
        await run(["/usr/bin/codesign", "--force", "--sign", "-", "--preserve-metadata=identifier,entitlements", binary]);
      }
    }
    await run(["/usr/bin/codesign", "--force", "--sign", "-", staged]);
  }
  await run(["/usr/bin/codesign", "--verify", "--deep", "--strict", staged]);
  // ditto would update an existing zip in place. Always build a fresh archive.
  await run(["/usr/bin/ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", staged, pending]);
  await rename(pending, archive);
} finally {
  await rm(pending, { force: true });
  await rm(temporary, { recursive: true, force: true });
}

const hash = new Bun.CryptoHasher("sha256");
for await (const chunk of Bun.file(archive).stream()) hash.update(chunk);
const checksum = hash.digest("hex");
await Bun.write(`${archive}.sha256`, `${checksum}  ${filename}\n`);

function cask(url: string, homepage: string) {
  return `cask "moody" do
  version "${project.version}"
  sha256 "${checksum}"

  url "${url}"
  name "Moody"
  desc "Visual design board with local MCP integration"
  homepage "${homepage}"

  depends_on arch: :${arch === "arm64" ? "arm64" : "x86_64"}
  depends_on macos: :sonoma

  app "Moody.app"
  binary "#{appdir}/Moody.app/Contents/Resources/app/moody-mcp/moody-mcp"
end
`;
}

const release = repository ? `https://github.com/${repository}` : undefined;
const local = join(directory, "local/Casks/moody.rb");
await Bun.write(local, cask(pathToFileURL(archive).href, release ?? pathToFileURL(resolve("docs/index.html")).href));
console.log(`Archive: ${archive}\nSHA-256: ${checksum}\nLocal cask: ${local}`);
if (release) {
  const tap = join(directory, "tap/Casks/moody.rb");
  await Bun.write(tap, cask(`${release}/releases/download/v#{version}/Moody-#{version}-macos-${arch}.zip`, release));
  console.log(`Release cask: ${tap}`);
}
