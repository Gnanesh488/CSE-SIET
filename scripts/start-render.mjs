import { spawn } from "node:child_process";
import { createJiti } from "jiti";

const { hostedOrigin } = await createJiti(import.meta.url).import("../src/server/auth/hosting.ts");
const env = {...process.env, NODE_ENV:"production"};
const port = process.env.PORT;
if (!port || !/^[1-9]\d{0,4}$/.test(port) || Number(port)>65535 || !hostedOrigin(env))
  throw Error("Invalid Render port, origin or hosted demo settings. See docs/hosting.md.");
const child = spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","0.0.0.0","--port",port],
  {stdio:"inherit",env});
for (const signal of ["SIGTERM","SIGINT"]) process.on(signal,()=>child.kill(signal));
child.on("exit", code=>{process.exitCode=code??1;});
