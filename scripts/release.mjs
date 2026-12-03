import { appendFile } from "node:fs/promises";
import semanticRelease from "semantic-release";

const result = await semanticRelease();
const version = result?.nextRelease.version ?? "";

if (process.env.GITHUB_OUTPUT) {
  await appendFile(process.env.GITHUB_OUTPUT, `version=${version}\n`);
}

if (version) {
  console.log(`Released v${version}`);
} else {
  console.log("No release was required for this commit.");
}
