import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const REQUIRED_FILES = Object.freeze([
  "package.json",
  "wasm.js",
  "wasm_bg.wasm",
  "wasm.d.ts",
]);

function readVersion(fsImpl, file) {
  const parsed = JSON.parse(fsImpl.readFileSync(file, "utf8"));
  if (typeof parsed.version !== "string" || parsed.version.length === 0) {
    throw new Error(`Package version is missing in ${file}.`);
  }
  return parsed.version;
}

export function stageWasmSwc({
  projectRoot = process.cwd(),
  fsImpl = fs,
} = {}) {
  const requireFromProject = createRequire(
    path.join(projectRoot, "package.json"),
  );

  const nextPackagePath = requireFromProject.resolve("next/package.json");
  const nextVersion = readVersion(fsImpl, nextPackagePath);
  const nextDirectory = path.dirname(nextPackagePath);

  const wasmPackagePath = requireFromProject.resolve(
    "@next/swc-wasm-nodejs/package.json",
  );
  const wasmVersion = readVersion(fsImpl, wasmPackagePath);
  const wasmDirectory = path.dirname(wasmPackagePath);

  if (nextVersion !== wasmVersion) {
    throw new Error(
      `Next.js ${nextVersion} and @next/swc-wasm-nodejs ${wasmVersion} must match.`,
    );
  }

  const destination = path.join(
    nextDirectory,
    "wasm",
    "@next/swc-wasm-nodejs",
  );
  const destinationPackage = path.join(destination, "package.json");
  const alreadyStaged =
    fsImpl.existsSync(destinationPackage) &&
    readVersion(fsImpl, destinationPackage) === wasmVersion &&
    REQUIRED_FILES.every((file) =>
      fsImpl.existsSync(path.join(destination, file)),
    );

  if (alreadyStaged) {
    return { staged: false, version: wasmVersion, destination };
  }

  fsImpl.mkdirSync(destination, { recursive: true });
  for (const file of REQUIRED_FILES) {
    const source = path.join(wasmDirectory, file);
    if (!fsImpl.existsSync(source)) {
      throw new Error(
        `@next/swc-wasm-nodejs is missing ${file}; run npm ci from the committed lockfile.`,
      );
    }
    fsImpl.copyFileSync(source, path.join(destination, file));
  }

  return { staged: true, version: wasmVersion, destination };
}
