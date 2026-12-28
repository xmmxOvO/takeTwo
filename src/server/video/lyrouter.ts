import { VideoProviderError, type VideoProvider } from "./types";

export const prompt = `Use 视频1 as the scene, camera and performance-timing reference.
Replace BOTH original subjects completely: replace the subject who starts on the viewer's left with the main subject from 图1, and replace the subject who starts on the viewer's right with the main subject from 图2.
Each image subject may be a person, an animal, or another character. Use the entire subject from its image, not just its face. Do not leave either original subject's face or body in the result.
Keep each replacement's species, identity, body shape, colors, textures and distinctive features consistent with its own image. Use clothing or accessories only when present in that image. Do not turn an animal into a human or give it the original subject's face, hair or clothing.
Track each original role throughout turns and occlusions; do not reassign identity by current screen position. Transfer each role's actions to its replacement in a way suited to that subject's anatomy.
Preserve the orange studio, hanging microphone, two-subject framing, camera position and performance timing.
No extra subjects, captions, scene changes, generated sound or music.`;
const endpoint = "https://api.lyrouter.com/v1/videos";
export const soloPrompt = `Use the entire main subject from 图1 as the only performer in a warm orange recording studio. Preserve the subject's species, identity, body proportions, colors, textures and existing accessories. Frame the subject beside a hanging microphone. With a fixed camera, show a lively solo performance with gentle rhythmic swaying and expressive movements suited to the subject's anatomy. Keep the performer in frame. No extra subjects, captions, cuts, generated sound or music.`;
const root =
  "https://pub-18203a2be8c44743951f70f7d40d0602.r2.dev/references/vocals-0p5s-v1";
export function headersForWan(env: Env) {
  if (!env.LYROUTER_API_KEY?.trim())
    throw new VideoProviderError(
      "missing_key",
      "Video service unavailable",
      false,
    );
  return { Authorization: "Bearer " + env.LYROUTER_API_KEY.trim() };
}
export function createWan(env: Env): VideoProvider {
  return {
    id: "lyrouter",
    async submit({
      style,
      imageUrls,
      durationSeconds: seconds,
      meta,
      isRetry,
    }) {
      if (isRetry) throw new Error("Check provider request history");
      const solo = style.id === "solo-v1";
      const size = meta.size;
      if (
        ![4, 15].includes(seconds) ||
        !["480P", "720P", "1080P"].includes(String(size)) ||
        imageUrls.length !== (solo ? 1 : 2) ||
        imageUrls.some((u) => !u.startsWith("https://"))
      ) {
        throw new VideoProviderError(
          "invalid_input",
          "Invalid public HTTPS inputs",
          false,
        );
      }
      const body = {
        model: "qwen/wan3.0-video",
        prompt: solo ? soloPrompt : prompt,
        reference_image: imageUrls,
        ...(solo
          ? {}
          : {
              input_reference: [
                root + "/reference-" + seconds + "s-video-only.mp4",
              ],
            }),
        seconds,
        size,
        ratio: "adaptive",
        generate_audio: false,
      };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { ...headersForWan(env), "Content-Type": "application/json" },
        redirect: "manual",
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify(body),
      });
      if ([400, 401, 402, 403, 404, 413, 422, 429].includes(res.status))
        throw new VideoProviderError(
          "provider_" + res.status,
          "Submission rejected",
          false,
        );
      if (!res.ok) throw new Error("Unconfirmed submission");
      const { id } = await res.json<{ id: string }>();
      if (!id || typeof id !== "string") throw new Error("Missing task ID");
      return { requestId: id, meta };
    },
    async status(id, meta) {
      const url = endpoint + "/" + encodeURIComponent(id);
      const response = await fetch(url, {
        headers: headersForWan(env),
        redirect: "manual",
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error("Status check unavailable");
      const data = await response.json<{
        status: string;
        error?: { message?: string };
        usage?: { duration_seconds?: number; duration?: number };
      }>();
      if (
        data.status === "failed" &&
        /failed to download media/i.test(data.error?.message ?? "")
      )
        return {
          state: "failed",
          code: "media_download_failed",
          message: "Provider could not download reference media",
        };
      if (["failed", "cancelled", "canceled"].includes(data.status))
        return {
          state: "failed",
          code: data.status,
          message: "Video was not produced",
        };
      if (data.status !== "completed") return { state: "pending" };
      const usage = Number(
        data.usage?.duration_seconds ?? data.usage?.duration,
      );
      const rates = JSON.parse(env.WAN_CENTS_PER_SECOND || "{}");
      const rate = Number(rates[String(meta.size)]);
      return {
        state: "completed",
        output: { url: url + "/content" },
        usageSeconds: usage > 0 ? usage : undefined,
        costCents: rate > 0 && usage > 0 ? Math.round(rate * usage) : undefined,
      };
    },
    costCents: () => 0,
  };
}
