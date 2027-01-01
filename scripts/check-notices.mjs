import { createJiti } from "jiti";
import { resolve } from "node:path";
const j = createJiti(import.meta.url,{alias:{"@":resolve("src")}});
const {checkNoticeRoutes} = await j.import("../src/server/integration/notice-check.ts");
const scope = {scope:"sandbox-receipts",productionReady:false,recipientDataSent:false};
try {
  if (process.argv.length !== 4 || process.argv[2] !== "--synthetic-only") throw Error();
  const check = await checkNoticeRoutes(process.env,process.argv[3]);
  console.log(JSON.stringify({...scope,...check}));
  if (!check.ok) process.exitCode = 2;
} catch {
  console.error(JSON.stringify({...scope,ok:false,failedStep:"configuration"}));
  process.exitCode = 1;
}
