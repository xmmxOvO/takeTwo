import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const origin = "http://localhost:3000";
let cookie = "";
async function request(path, data, status) {
  const url = new URL(path, origin);
  assert.equal(url.origin, origin);
  const form = data instanceof FormData;
  const r = await fetch(url, {
    method: data ? "POST" : "GET",
    redirect: "error",
    headers: {
      origin,
      cookie,
      ...(data && !form ? { "content-type": "application/json" } : {}),
    },
    body: form ? data : JSON.stringify(data),
    signal: AbortSignal.timeout(30000),
  });
  if (path === "/api/auth/dev-login")
    cookie = r.headers
      .getSetCookie()
      .map((x) => x.split(";")[0])
      .join("; ");
  if (status ? r.status !== status : !r.ok)
    throw Error(path + " HTTP " + r.status);
  return r;
}
const json = async (...args) => (await request(...args)).json();
async function mockOnly() {
  const { config, user } = await json("/api/me");
  assert(
    config.devLogin && config.demoVideo && config.paymentProvider === "mock",
    "Local mock mode required",
  );
  return user?.credits;
}
await mockOnly();
await json("/api/auth/dev-login", {
  email: crypto.randomUUID() + "@example.com",
});
assert.equal(await mockOnly(), 120);
const ids = await Promise.all(
  ["left", "right"].map(async (side) => {
    const form = new FormData();
    form.append(
      "file",
      new Blob([readFileSync("samples/" + side + ".jpg")], {
        type: "image/jpeg",
      }),
      side + ".jpg",
    );
    return (await json("/api/uploads", form)).upload.id;
  }),
);
const base = { size: "480P", durationId: "short", locale: "en", consent: true };
const path = "/api/generations";
for (const [styleId, uploadIds] of [
  ["solo-v1", ids],
  ["lobby-v1", ids.slice(0, 1)],
]) {
  await mockOnly();
  await request(
    path,
    { ...base, styleId, uploadIds, clientRequestId: crypto.randomUUID() },
    400,
  );
}
for (const [name, seconds, fail] of [
  ["lobby", 4, false],
  ["solo", 15, false],
  ["lobby", 4, true],
]) {
  const balance = await mockOnly();
  const body = {
    ...base,
    styleId: name + "-v1",
    durationId: seconds === 4 ? "short" : "full",
    uploadIds: name === "solo" ? ids.slice(0, 1) : ids,
    clientRequestId: crypto.randomUUID(),
    mockOutcome: fail ? "fail" : undefined,
  };
  let { generation: g } = await json(path, body);
  assert.equal(await mockOnly(), balance - seconds * 4);
  assert.equal((await json(path, body)).generation.id, g.id);
  for (let i = 0; i < 60 && ["queued", "processing"].includes(g.status); i++) {
    await delay(1000);
    g = (await json(path + "/" + g.id)).generation;
  }
  assert.equal(g.status, fail ? "failed" : "succeeded");
  assert.equal(await mockOnly(), balance - (fail ? 0 : seconds * 4));
  if (!fail) {
    const url = new URL(g.videoUrl, origin);
    url.searchParams.set("download", "1");
    const r = await request(url);
    assert.match(r.headers.get("content-type"), /video\/mp4/);
    const actual = Buffer.from(await r.arrayBuffer());
    assert(
      actual.equals(
        readFileSync("seed/templates/" + name + "-" + seconds + ".mp4"),
      ),
      "Unexpected MP4",
    );
  }
  console.log(name, seconds + "s", fail ? "refund OK" : "download OK");
}
console.log("Local mock verification passed");
