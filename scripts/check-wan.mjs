// 只读检查。禁止重定向，不输出请求头、响应正文或异常内容。

import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

let key;
try {
  const local = parseEnv(
    readFileSync(new URL("../.dev.vars", import.meta.url), "utf8"),
  );
  key = local.LYROUTER_API_KEY?.trim();
} catch (error) {
  if (error.code !== "ENOENT") {
    console.error("Cannot read .dev.vars");
    process.exit(1);
  }
}
key ||= process.env.LYROUTER_API_KEY?.trim();
if (!key) {
  console.error("No LYRouter key injected. Authentication not tested.");
  process.exit(2);
}
try {
  const response = await fetch("https://api.lyrouter.com/v1/models", {
    method: "GET",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + key },
  });
  if (!response.ok) {
    console.error("Model list request failed. HTTP", response.status);
    process.exitCode = 3;
  } else {
    const { data } = await response.json();
    if (!Array.isArray(data)) throw new Error();
    const available = data.some((item) => item?.id === "qwen/wan3.0-video");
    console.log(
      "Authentication OK. qwen/wan3.0-video",
      available ? "listed" : "not listed",
    );
    if (!available) process.exitCode = 4;
  }
} catch {
  console.error(
    "Could not verify the model list. Check network access and API response format.",
  );
  process.exitCode = 5;
}
