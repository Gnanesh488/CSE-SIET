// Run with Node built-ins alone, even if npm stopped during extraction.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

function checkInstall(root) {
  const read = path => JSON.parse(readFileSync(resolve(root,path),"utf8"));
  const requireHere = createRequire(resolve(root,"package.json"));
  const lock = read("package-lock.json").packages;
  const installed = read("node_modules/.package-lock.json").packages;
  for (const [path, expected] of Object.entries(lock)) {
    if (!path || expected.optional) continue;
    if (installed[path]?.version !== expected.version ||
        read(path+"/package.json").version !== expected.version)
      throw Error("Missing or outdated package: "+path);
  }
  for (const name of Object.keys(lock[""].dependencies)) requireHere.resolve(name);
  requireHere.resolve("next/dist/bin/next");
  requireHere.resolve("typescript");
  requireHere.resolve("@tailwindcss/postcss");
  if (typeof requireHere("jiti").createJiti !== "function")
    throw Error("The jiti loader is incomplete.");
  if (process.platform === "win32") {
    // npm can skip failed downloads for platform-specific optional packages.
    requireHere("@next/swc-win32-"+process.arch+"-msvc");
    requireHere("@tailwindcss/oxide");
    requireHere("lightningcss");
    requireHere("sharp");
  }
}

try {
  checkInstall(process.cwd());
} catch {
  console.error("Demo packages are missing or incomplete.");
  process.exitCode=1;
}
