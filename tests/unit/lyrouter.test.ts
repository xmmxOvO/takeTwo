import { afterEach, it, expect, vi } from "vitest";
import { createWan, prompt } from "#/server/video/lyrouter";
import { fetchSafeOutput } from "#/server/jobs";
import { defaultStyle } from "#/config/site";

const env = {
  LYROUTER_API_KEY: "dummy",
  WAN_CENTS_PER_SECOND: '{"480P":3}',
} as Env;
afterEach(() => vi.unstubAllGlobals());
it.each([4, 15])("双图及 %i 秒参考片严格匹配", async (seconds) => {
  const wan = createWan(env);
  const fake = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ id: "task" }))
    .mockResolvedValueOnce(Response.json({ status: "in_progress" }))
    .mockResolvedValueOnce(
      Response.json({
        status: "completed",
        usage: { duration_seconds: seconds * 2 },
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "https://cdn.example.org/movie.mp4" },
      }),
    )
    .mockResolvedValueOnce(new Response("movie"));
  vi.stubGlobal("fetch", fake);
  const imageUrls = ["https://example.org/left", "https://example.org/right"];
  const input = {
    imageUrls,
    durationSeconds: seconds,
    meta: { size: "480P" },
    style: defaultStyle,
    sourceVideoKey: "",
    sourceVideoUrl: "",
    webhookUrl: "",
    generationId: "g",
  };
  const { requestId, meta } = await wan.submit(input);
  const [url, options] = fake.mock.calls[0]!;
  expect(url).toBe("https://api.lyrouter.com/v1/videos");
  expect(options.headers).toEqual({
    Authorization: "Bearer dummy",
    "Content-Type": "application/json",
  });
  expect(JSON.parse(options.body)).toEqual({
    model: "qwen/wan3.0-video",
    seconds,
    size: "480P",
    ratio: "adaptive",
    generate_audio: false,
    prompt,
    reference_image: imageUrls,
    input_reference: [
      "https://pub-18203a2be8c44743951f70f7d40d0602.r2.dev/references/vocals-0p5s-v1/reference-" +
        seconds +
        "s-video-only.mp4",
    ],
  });
  expect(await wan.status(requestId, meta)).toEqual({ state: "pending" });
  const done = await wan.status(requestId, meta);
  expect(done).toMatchObject({
    state: "completed",
    costCents: seconds * 6,
    output: { url: url + "/task/content" },
  });
  await expect(
    fetchSafeOutput(env, url + "/task/content", true),
  ).rejects.toThrow();
  expect(
    await (await fetchSafeOutput(env, url + "/task/content", true)).text(),
  ).toBe("movie");
  expect(fake.mock.calls[4]![1].headers.Authorization).toBe("Bearer dummy");
  expect(fake.mock.calls[5]![1].headers).toBeUndefined();
  await expect(wan.submit({ ...input, isRetry: true })).rejects.toThrow();
  expect(fake).toHaveBeenCalledTimes(6);
});
it.each(["failed", "canceled", "cancelled"])("确认终态 %s", async (status) => {
  vi.stubGlobal("fetch", async () => Response.json({ status }));
  expect(await createWan(env).status("task", {})).toMatchObject({
    state: "failed",
  });
});

it("图片走独立域名，站点及模板地址不变", async () => {
  const { signedUploadUrl, verifyUploadSignature, templateSourceUrl } =
    await import("#/server/media");
  const config = {
    SITE_URL: "http://localhost:3000",
    PUBLIC_MEDIA_URL: "https://media.example.org/",
    SESSION_SECRET: "test-only",
  } as Env;
  const id = "upl_abcdefghijklmnop";
  const url = new URL(await signedUploadUrl(config, id));
  expect(url.origin).toBe("https://media.example.org");
  expect(url.pathname).toBe("/media/uploads/" + id);
  expect(
    await verifyUploadSignature(
      config,
      id,
      url.searchParams.get("exp"),
      url.searchParams.get("sig"),
    ),
  ).toBe(true);
  expect(templateSourceUrl(config, "sample.mp4")).toBe(
    "http://localhost:3000/media/templates/sample.mp4",
  );
});

it.each([4, 15])(
  "允许自由选择 %i 秒对应的所有分辨率",
  async (durationSeconds) => {
    const submit = vi.fn(async (_url: string, _options: RequestInit) =>
      Response.json({ id: "mock-task" }),
    );
    vi.stubGlobal("fetch", submit);
    for (const size of ["480P", "720P", "1080P"]) {
      await createWan(env).submit({
        durationSeconds,
        meta: { size },
        style: defaultStyle,
        generationId: "mock",
        imageUrls: ["https://example.org/left", "https://example.org/right"],
        sourceVideoKey: "",
        sourceVideoUrl: "",
        webhookUrl: "",
      });
      const body = JSON.parse(String(submit.mock.calls.at(-1)![1].body));
      expect(body).toMatchObject({ seconds: durationSeconds, size });
      expect(body.input_reference[0]).toMatch(
        new RegExp("reference-" + durationSeconds + "s-video-only[.]mp4$"),
      );
    }
  },
);

it.each([502, 302, 200])(
  "预检拒绝断线、重定向或内容错误 HTTP %i",
  async (status) => {
    const { verifyWanImages } = await import("#/server/video/wan-images");
    const get = vi.fn(
      async () =>
        new Response("bad", {
          status,
          headers: { "content-type": "image/jpeg", "content-length": "3" },
        }),
    );
    vi.stubGlobal("fetch", get);
    const upload = {
      id: "upl_test",
      size_bytes: 3,
      content_type: "image/jpeg",
      sha256: "wrong",
    } as import("#/server/types").UploadRow;
    await expect(
      verifyWanImages(
        {
          SITE_URL: "https://images.example.org",
          SESSION_SECRET: "fixture",
        } as Env,
        [upload, upload],
      ),
    ).rejects.toMatchObject({ code: "wan_image_unavailable" });
    expect(get).toHaveBeenCalledTimes(2);
  },
);

it("上游素材下载失败保留原因，不保存签名地址", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      status: "failed",
      error: {
        message:
          "Failed to download media (media[1], url: https://example.org/?sig=private)",
      },
    }),
  );
  const status = await createWan(env).status("test", {});
  expect(status).toMatchObject({
    state: "failed",
    code: "media_download_failed",
  });
  expect(JSON.stringify(status)).not.toContain("private");
});

it.each([4, 15])("单图 %i 秒不发参考视频", async (durationSeconds) => {
  const { findStyle } = await import("#/config/site");
  const { soloPrompt } = await import("#/server/video/lyrouter");
  const post = vi.fn(async (_url: string, _options: RequestInit) =>
    Response.json({ id: "solo" }),
  );
  vi.stubGlobal("fetch", post);
  for (const size of ["480P", "720P", "1080P"]) {
    const input = {
      durationSeconds,
      style: findStyle("solo-v1")!,
      generationId: "solo",
      meta: { size },
      imageUrls: ["https://example.org/solo"],
      sourceVideoKey: "",
      sourceVideoUrl: "",
      webhookUrl: "",
    };
    await createWan(env).submit(input);
    expect(JSON.parse(String(post.mock.calls.at(-1)![1].body))).toEqual({
      prompt: soloPrompt,
      model: "qwen/wan3.0-video",
      seconds: durationSeconds,
      size,
      ratio: "adaptive",
      reference_image: input.imageUrls,
      generate_audio: false,
    });
    await expect(
      createWan(env).submit({
        ...input,
        imageUrls: [...input.imageUrls, ...input.imageUrls],
      }),
    ).rejects.toThrow();
  }
  expect(post).toHaveBeenCalledTimes(3);
});
