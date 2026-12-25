import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { inspectClosedNetwork, resolveNetworkReference } from "./public/discovery.js";

async function verify(reference, directory) {
  const { base } = resolveNetworkReference(reference);
  const root = await realpath(directory);
  const { report } = await inspectClosedNetwork(reference, async url => {
    const segments = url.pathname.slice(base.pathname.length).split("/").map(decodeURIComponent);
    if (segments.some(segment => !segment || segment === "." || segment === ".." || /[/\\\0]/.test(segment))) {
      throw new Error("Invalid artifact path.");
    }
    const artifact = await realpath(resolve(root, ...segments));
    const fromRoot = relative(root, artifact);
    if (isAbsolute(fromRoot) || fromRoot === ".." || fromRoot.startsWith(".." + sep)) {
      throw new Error("Artifact is outside the saved site directory.");
    }
    return JSON.parse(await readFile(artifact, "utf8"));
  });
  console.log(JSON.stringify(report, null, 2));
}

const [reference, directory, ...extra] = process.argv.slice(2);
try {
  if (!reference || !directory || extra.length) {
    throw new Error("Usage: node verify-discovery.js <network-url> <saved-site-directory>");
  }
  await verify(reference, directory);
} catch (error) {
  console.error(`Discovery verification failed: ${error.message}`);
  process.exitCode = 1;
}
