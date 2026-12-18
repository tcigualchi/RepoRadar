import { copyFile, mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(
  await readFile(path.join(root, "src-tauri", "tauri.conf.json"), "utf8"),
);
const source = path.join(
  root,
  "src-tauri",
  "target",
  "release",
  "bundle",
  "nsis",
  `RepoRadar_${config.version}_x64-setup.exe`,
);
const folder = path.join(root, "release");
const destination = path.join(folder, `RepoRadar-${config.version}-Setup.exe`);

await mkdir(folder, { recursive: true });
await copyFile(source, destination);
console.log(`Installer copied to ${destination}`);
