import { createJiti } from "jiti";
const j = createJiti(import.meta.url);
const {providerStatus} = await j.import("../src/server/integration/provider-status.ts");

if (process.argv.length !== 3 || process.argv[2] !== "--read-only") {
  console.error("Specify --read-only to inspect configured sender resources.");
  process.exitCode = 1;
} else {
  const report = await providerStatus(process.env);
  console.log(JSON.stringify(report));
  if (!report.ok) process.exitCode = 2;
}
