/** Download and manifest updates for the Stopping_Table source pages. */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { CACHE, readManifest } from "./sources.js";
import { canonicalNcnr } from "./sourcesCapture.js";
import { sha256 } from "./sourcesIon.js";

/** Download one source page and canonicalize Cloudflare request tokens. */
function download(form) {
  const path = join(CACHE, form.file);
  const temporary = `${path}.part`;
  const args = [
    "-sL",
    "-o",
    temporary,
    "-w",
    "%{http_code}",
    ...(form.form ? ["--data", form.form] : []),
    form.url,
  ];
  const code = execFileSync("/usr/bin/curl", args, {
    encoding: "utf8",
  }).trim();
  if (code !== "200") {
    rmSync(temporary, { force: true });
    throw new Error(`${form.url} (${form.form ?? "GET"}): HTTP ${code}`);
  }
  writeFileSync(temporary, canonicalNcnr(readFileSync(temporary, "utf8")));
  renameSync(temporary, path);
}

/** Fetch missing source pages and update their shared cache manifest rows. */
export function fetchStoppingFiles(
  forms,
  { refresh = false, log = console.log } = {},
) {
  mkdirSync(CACHE, { recursive: true });
  const manifest = readManifest();
  for (const form of Object.values(forms)) {
    const path = join(CACHE, form.file);
    let retrieved = manifest[form.file]?.retrieved;
    if (refresh || !existsSync(path)) {
      download(form);
      retrieved = new Date().toISOString().slice(0, 10);
      log(`fetched ${form.file}`);
    }
    const method = form.form
      ? { method: "POST", form: form.form }
      : { method: "GET" };
    manifest[form.file] = {
      url: form.url,
      ...method,
      retrieved,
      sha256: sha256(readFileSync(path)),
    };
  }
  writeFileSync(
    join(CACHE, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
}
