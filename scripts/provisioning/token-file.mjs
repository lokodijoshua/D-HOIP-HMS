import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export function assertTokenDestinationAvailable(tokenFile) {
  if (!tokenFile || tokenFile.trim().length === 0) {
    throw new Error("A token file path is required.");
  }
  const absolute = path.resolve(tokenFile);
  if (fs.existsSync(absolute)) {
    throw new Error("The token file already exists; refusing to overwrite.");
  }
  const parent = path.dirname(absolute);
  const stat = fs.statSync(parent);
  if (!stat.isDirectory()) {
    throw new Error("The token file parent is not a directory.");
  }
  fs.accessSync(parent, fs.constants.W_OK);
  return absolute;
}

function secureWindowsFile(file) {
  if (process.platform !== "win32") return;
  if (!process.env.USERNAME) {
    throw new Error("Cannot determine the current Windows user for token ACL protection.");
  }
  const user = process.env.USERDOMAIN
    ? `${process.env.USERDOMAIN}\\${process.env.USERNAME}`
    : process.env.USERNAME;
  execFileSync(
    "icacls",
    [file, "/inheritance:r", "/grant:r", `${user}:F`, "SYSTEM:F", "Administrators:F"],
    { stdio: "ignore" },
  );
  const output = execFileSync("icacls", [file], { encoding: "utf8" });
  if (/Everyone|BUILTIN\\Users|Authenticated Users/i.test(output)) {
    throw new Error("The token file ACL still allows a broad Windows principal.");
  }
}

export function publishTokenFile(tokenFile, token, options = {}) {
  const absolute = assertTokenDestinationAvailable(tokenFile);
  const secure = options.secureFile ?? secureWindowsFile;
  let fd;
  try {
    fd = fs.openSync(absolute, "wx", 0o600);
    secure(absolute);
    fs.writeSync(fd, `${token}\n`, null, "utf8");
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    return absolute;
  } catch (error) {
    try {
      if (fd !== undefined) fs.closeSync(fd);
    } catch {
      // Preserve the original failure.
    }
    try {
      if (fs.existsSync(absolute)) fs.unlinkSync(absolute);
    } catch {
      // Preserve the original failure.
    }
    throw error;
  }
}
