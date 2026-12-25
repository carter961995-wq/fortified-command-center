import { copyFile, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { writeZipStore } from "./write-zip-store.mjs";

const root = process.cwd();
const outDir = path.join(root, "dist-desktop");
const instructionsName = "HOW_TO_OPEN_WINDOWS_BUILD.txt";
const instructionsPath = path.join(outDir, instructionsName);
const installerName = "Install Fortified Command Center.exe";

const instructions = `Fortified Command Center — Windows download

1. Extract the ZIP and open Install Fortified Command Center.exe.
2. Finish setup. Open Fortified Command Center from the Desktop or Start menu.
3. The dashboard opens after the local server starts. If startup fails, use Retry.
4. To load your private data, open National Operations and select Import operating records.

For GitHub builds, the verified Windows download is published after the
Windows installation test and the Microsoft Defender and ClamAV scans pass.
If Windows identifies a threat, leave the file blocked and check the scan results
for the exact release. Your computer's download prompt also shows the publisher
when the installer has a trusted signature.
`;

const entries = await readdir(outDir, { withFileTypes: true }).catch(() => null);
if (!entries) {
  throw new Error(`Missing ${outDir}. Run npm run desktop:dist:win first.`);
}

const topLevelFiles = entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
const installerCandidates = topLevelFiles.filter(
  (name) => name.toLowerCase().endsWith(".exe") && name !== installerName,
);

if (installerCandidates.length === 0) {
  throw new Error(
    `No Windows NSIS installer .exe found under ${outDir}.\n${topLevelFiles.join("\n")}`,
  );
}

const winNamed = installerCandidates.filter((name) => /-win-/i.test(name));
const sourceInstaller = (winNamed.length > 0 ? winNamed : installerCandidates).sort((a, b) =>
  a.localeCompare(b),
)[0];
const publishedInstallerPath = path.join(outDir, installerName);
await copyFile(path.join(outDir, sourceInstaller), publishedInstallerPath);

const version = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")).version;
const zipName = `Fortified Command Center-${version}-win-x64.zip`;
const zipPath = path.join(outDir, zipName);

await writeFile(instructionsPath, instructions, "utf8");

// Replace electron-builder's unpacked-folder zip (a pile of DLLs) with a zip
// Codemagic can list as a first-class download that contains the installer.
for (const name of topLevelFiles) {
  if (name.toLowerCase().endsWith(".zip")) {
    await unlink(path.join(outDir, name));
  }
}

await writeZipStore(zipPath, [
  { name: installerName, data: await readFile(publishedInstallerPath) },
  { name: instructionsName, data: Buffer.from(instructions, "utf8") },
]);

const published = await readdir(outDir);
console.log("Windows artifact summary:");
for (const name of published.filter(
  (item) =>
    item === installerName ||
    item === zipName ||
    item === instructionsName ||
    item.toLowerCase().endsWith(".exe"),
)) {
  console.log(`  ${name}`);
}
