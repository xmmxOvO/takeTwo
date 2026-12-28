import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  AudioLines,
  ImagePlus,
  Play,
  Coins,
  Download,
  Sparkles,
  Maximize,
  Pause,
  Volume2,
  VolumeX,
  ArrowUpRight,
} from "lucide-react";
import { site } from "#/config/site";
import { rates, type Size } from "#/config/duet";
import { api, errorCode, type Generation } from "#/lib/api";
import { useSession, signInHref } from "#/lib/session";
import { saveDraft, loadDraft, clearDraft } from "#/lib/photo-draft";
import { pageHead, useContent } from "#/lib/i18n";
import "@fontsource/anton/index.css";
import "#/studio.css";

export const Route = createFileRoute("/{-$locale}/")({
  head: () =>
    pageHead(
      "en",
      "/",
      "Hotel Lobby AI Duet Generator | TakeTwo",
      "Cast two characters in a Hotel Lobby duet. Choose the opening positions, generate a short video and download your MP4.",
    ),
  component: Studio,
});

function Player({ seconds, solo }: { seconds: number; solo: boolean }) {
  const clip = solo ? "solo" : "lobby";
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(false);
  const [playing, play] = useState(false);
  const [time, seek] = useState(0);
  const toggle = () => {
    const v = ref.current!;
    if (v.paused) {
      if (v.currentTime >= seconds) v.currentTime = 0;
      void v.play();
    } else v.pause();
  };
  return (
    <div className="screen">
      <video
        ref={ref}
        src={"/media/templates/" + clip + "-" + seconds + ".mp4?v=takeTwoSound1"}
        poster={"/" + clip + ".jpg?v=takeTwoSound1"}
        muted={muted}
        onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
        playsInline
        preload="metadata"
        onClick={toggle}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (v.currentTime >= seconds) {
            v.pause();
            v.currentTime = 0;
          }
          seek(v.currentTime);
        }}
        onPlay={() => play(true)}
        onPause={() => play(false)}
      />
      <div className="slate">
        <i /> TEMPLATE PREVIEW
      </div>
      {!playing && (
        <button className="play" onClick={toggle} aria-label="Play template">
          <Play fill="currentColor" />
        </button>
      )}
      <div className="transport">
        <button onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          {playing ? <Pause /> : <Play fill="currentColor" />}
        </button>
        <span>0:{String(Math.floor(time)).padStart(2, "0")}</span>
        <input
          aria-label="Seek"
          type="range"
          min="0"
          max={seconds}
          step=".01"
          value={time}
          onChange={(e) => (ref.current!.currentTime = Number(e.target.value))}
        />
        <span>0:{String(seconds).padStart(2, "0")}</span>
        <button
          aria-label={muted ? "Unmute" : "Mute"}
          onClick={() => { if (ref.current) ref.current.muted = !ref.current.muted; }}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
        <button
          aria-label="Fullscreen"
          onClick={() => ref.current?.requestFullscreen()}
        >
          <Maximize />
        </button>
      </div>
    </div>
  );
}
function Photo({
  file,
  side,
  pick,
  disabled,
}: {
  file?: Blob;
  side: string;
  pick: (f: Blob) => void;
  disabled: boolean;
}) {
  const [src, set] = useState("");
  useEffect(() => {
    if (!file) {
      set("");
      return;
    }
    const url = URL.createObjectURL(file);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <label
      className="cast"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!disabled && e.dataTransfer.files[0]) pick(e.dataTransfer.files[0]);
      }}
    >
      <input
        type="file"
        aria-label={side}
        accept="image/png,image/jpeg,image/webp"
        disabled={disabled}
        onChange={(e) => {
          if (e.target.files?.[0]) pick(e.target.files[0]);
          e.target.value = "";
        }}
      />
      {src ? <img alt={side} src={src} /> : <ImagePlus size={27} />}
      <strong>{side}</strong>
      <span>{src ? "Replace image" : "Upload image"}</span>
    </label>
  );
}

function Studio() {
  const { user, refresh, config, loading } = useSession();
  const c = useContent();
  const [solo, setSolo] = useState(false);
  const styleId = solo ? "solo-v1" : "lobby-v1";
  const [files, setFiles] = useState<(Blob | undefined)[]>([]);
  const [seconds, duration] = useState(15);
  const [size, resolution] = useState<Size>("720P");
  const [consent, agree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, tell] = useState("");
  const [job, setJob] = useState<Generation>();
  const request = useRef("");
  const cost = rates[size] * seconds,
    low = user && user.credits < cost;
  const active = job?.status === "processing" || job?.status === "queued";
  const locked = busy || active || loading;
  const login = signInHref(config, "/", "/sign-in");
  const durationId = seconds === 4 ? "short" : "full";
  useEffect(() => {
    void loadDraft().then((d) => {
      if (d) {
        setSolo(d.styleId === "solo-v1");
        setFiles([d.file, d.file2]);
        duration(d.durationId === "short" ? 4 : 15);
        agree(d.consent);
        if (d.size) resolution(d.size);
      }
    });
  }, []);
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const key = "pending-" + user.id;
    const pending = sessionStorage.getItem(key);
    if (pending) request.current = pending;
    void api<{ generations: Generation[] }>("/api/generations")
      .then(({ generations }) => {
        if (!alive) return;
        const match =
          pending && generations.find((g) => g.clientRequestId === pending);
        if (match) {
          request.current = "";
          sessionStorage.removeItem(key);
        }
        const latest =
          match ||
          generations.find((g) =>
            ["queued", "processing"].includes(g.status),
          ) ||
          generations[0];
        if (
          latest &&
          (pending ||
            ["queued", "processing"].includes(latest.status) ||
            !latest.expired)
        )
          setJob(latest);
      })
      .catch(() =>
        tell("Could not load your videos. Refresh to check your last take."),
      );
    return () => {
      alive = false;
    };
  }, [user?.id]);
  useEffect(() => {
    if (!job || !active) return;
    const timer = setTimeout(async () => {
      try {
        const { generation } = await api<{ generation: Generation }>(
          "/api/generations/" + job.id,
        );
        setJob(generation);
        if (["succeeded", "failed"].includes(generation.status))
          await refresh();
      } catch {
        setJob({ ...job });
      }
    }, 2500);
    return () => clearTimeout(timer);
  }, [job, active, refresh]);
  function pick(i: number, f: Blob) {
    if (
      !site.upload.contentTypes.some((t) => t === f.type) ||
      f.size > site.upload.maxBytes
    )
      return tell("Choose a JPG, PNG or WebP under 10 MB.");
    const next = [...files];
    next[i] = f;
    if (job?.status === "failed") setJob(undefined);
    setFiles(next);
    tell("");
    agree(false);
  }
  async function submit() {
    if (locked) return;
    tell("");
    if (!user || low) {
      await saveDraft({
        file: files[0],
        file2: files[1],
        durationId,
        size,
        styleId,
        consent,
      });
      location.href = user ? "/pricing" : login;
      return;
    }
    if (!files[0] || (!solo && !files[1]))
      return tell("Add an image for each opening position.");
    if (!consent)
      return tell(
        "Please confirm you have permission to use the selected images.",
      );
    setBusy(true);
    try {
      const uploadIds = await Promise.all(
        files.slice(0, solo ? 1 : 2).map(async (f) => {
          const form = new FormData();
          form.append("file", f!, "cast." + f!.type.split("/")[1]);
          return (
            await api<{ upload: { id: string } }>("/api/uploads", { form })
          ).upload.id;
        }),
      );
      request.current ||= crypto.randomUUID();
      sessionStorage.setItem("pending-" + user.id, request.current);
      const { generation } = await api<{ generation: Generation }>(
        "/api/generations",
        {
          json: {
            styleId,
            uploadIds,
            size,
            durationId,
            consent,
            locale: "en",
            clientRequestId: request.current,
          },
        },
      );
      request.current = "";
      sessionStorage.removeItem("pending-" + user.id);
      setJob(generation);
      await clearDraft();
      await refresh();
    } catch (e) {
      const code = errorCode(e);
      tell(
        code === "insufficient_credits"
          ? "Not enough credits. See pricing."
          : code === "network_error"
            ? "Connection interrupted. Retry to check this same request."
            : Object.hasOwn(c.errors, code)
              ? String(c.errors[code as keyof typeof c.errors])
              : "Could not start this take. Check your images and account, then try again.",
      );
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  const output =
    job?.videoUrl && !job.expired && !job.removed ? job.videoUrl : null;
  return (
    <div className="studio">
      <header>
        <nav>
          <a className="wordmark" href="/">
            <AudioLines strokeWidth={3.2} />
            {site.brandName}
          </a>
          <a href="#how">How it works</a>
          <a href="/pricing">Pricing</a>
          <a className="signin" href={user ? "/dashboard" : login}>
            {user ? "My videos" : "Sign in"} <ArrowUpRight size={16} />
          </a>
        </nav>
      </header>
      <main>
        <div className="intro">
          <h1>
            HOTEL LOBBY <em>{solo ? "SOLO" : "DUET"}</em>
          </h1>
          <p>
            {solo
              ? "One photo. One mic. Take center stage."
              : "Two photos. One mic. Put your favorite duo in the orange studio."}
          </p>
        </div>
        <div className="desk">
          <section className="panel">
            <div className="segments modes">
              {["Duo · 2 photos", "Solo · 1 photo"].map((label, i) => (
                <button
                  key={label}
                  disabled={locked}
                  aria-pressed={solo === !!i}
                  onClick={() => {
                    if (solo !== !!i) {
                      setSolo(!!i);
                      setJob(undefined);
                      agree(false);
                      tell("");
                    }
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="line">
              <h2>{solo ? "Cast your soloist" : "Cast your duo"}</h2>
              <small>JPG, PNG, WebP · 10 MB each</small>
            </div>
            <div className={solo ? "pair single" : "pair"}>
              {(solo
                ? ["Solo performer"]
                : ["Starts on left", "Starts on right"]
              ).map((s, i) => (
                <Photo
                  key={s}
                  side={s}
                  file={files[i]}
                  pick={(f) => pick(i, f)}
                  disabled={locked}
                />
              ))}
              {!solo && (
                <button
                  className="swap"
                  aria-label="Swap images"
                  disabled={locked}
                  onClick={() => setFiles([files[1], files[0]])}
                >
                  <ArrowLeftRight size={18} />
                </button>
              )}
            </div>
            <div className="settings">
              {[
                ["Duration", [4, 15]],
                ["Resolution", Object.keys(rates)],
              ].map(([title, items]) => (
                <div key={String(title)}>
                  <b>{title}</b>
                  <div className="segments">
                    {(items as (number | string)[]).map((x) => (
                      <button
                        key={x}
                        disabled={locked}
                        aria-pressed={x === seconds || x === size}
                        onClick={() =>
                          typeof x === "number"
                            ? duration(x)
                            : resolution(x as Size)
                        }
                      >
                        {x}
                        {typeof x === "number" ? "s" : ""}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {files[0] && (solo || files[1]) && (
              <label className="permission">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => agree(e.target.checked)}
                />
                {c.generator.consent}
              </label>
            )}
            <div className="line balance">
              <b>
                <Coins size={16} />
                {cost} credits
              </b>
              <small>
                {user ? user.credits + " available" : "Sign in to see balance"}
              </small>
            </div>
            {config?.demoVideo && (
              <p className="demo-note">
                Demo mode · Sample clip only. Your photos won’t be animated.
              </p>
            )}
            {config?.demoVideo === false && (
              <p style={{ color: "#ff935f", fontSize: 13, marginBottom: 12 }}>
                Live · Wan 3.0 · Generating a video incurs a LYRouter charge.
              </p>
            )}
            <button className="go" disabled={locked} onClick={submit}>
              <Sparkles size={19} />
              {busy
                ? "Uploading and checking images…"
                : active
                  ? "Creating video…"
                  : low
                    ? "View plans"
                    : user
                      ? solo
                        ? "Generate solo"
                        : "Generate duet"
                      : "Sign in to generate"}
            </button>
            {message && <p role="alert">{message}</p>}
          </section>
          <section className="monitor">
            {output ? (
              <video className="result" controls playsInline src={output} />
            ) : (
              <Player solo={solo} key={styleId + seconds} seconds={seconds} />
            )}
            <div className="line info">
              <div>
                <h2>{output ? "Latest take" : "Hotel Lobby"}</h2>
                <small>
                  {output
                    ? job?.durationSeconds + " sec · MP4"
                    : solo
                      ? "Orange studio · Fixed camera · Solo performance"
                      : "Orange studio · Fixed camera · Two performers"}
                </small>
              </div>
              {output ? (
                <a className="signin" href={output + "?download=1"}>
                  <Download size={16} /> Download
                </a>
              ) : (
                <div className="bars" aria-hidden>
                  {Array.from({ length: 34 }, (_, i) => (
                    <i
                      key={i}
                      style={{
                        height:
                          5 +
                          Math.abs(Math.sin(i * 0.46) * Math.cos(i * 0.85)) *
                            30,
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
            {output && (
              <button onClick={() => setJob(undefined)}>
                Back to template
              </button>
            )}
            {active && !job?.review && (
              <progress
                aria-label="Generating video"
                style={{ width: "100%", accentColor: "#ff7139" }}
              />
            )}
            <p role="status">
              {job?.review
                ? "Submission unconfirmed. Credits held. Contact support with " +
                  job.id +
                  " before retrying."
                : active
                  ? job?.saving
                    ? "Saving your MP4. Interrupted downloads retry automatically."
                    : job?.status === "queued"
                      ? "Queued. Your credits are reserved."
                      : "Rendering your video. You can leave and check My videos later."
                  : job?.status === "failed"
                    ? (job.errorCode === "media_download_failed"
                        ? "The video provider could not fetch the reference media. "
                        : job.errorCode === "canceled" ||
                            job.errorCode === "cancelled"
                          ? "Generation canceled. "
                          : job.errorCode === "provider_400" ||
                              job.errorCode === "invalid_input"
                            ? "Check that the selected images are clear and accessible. "
                            : job.errorCode === "output_moderation_rejected"
                              ? "The result did not pass safety checks. "
                              : "The video service could not finish this take. ") +
                      "Your credits have been returned."
                    : config?.demoVideo
                      ? "Demo mode · Plays the original clip with sound."
                      : "Press play to hear the soundtrack."}
            </p>
          </section>
        </div>
        <section id="how">
          <h2>How it works</h2>
          <div>
            {[
              solo
                ? "Choose one clear image."
                : "Choose two clear images, one subject in each.",
              solo
                ? "Choose length and resolution."
                : "Set the opening positions, length and resolution.",
              "Preview your video and download the MP4.",
            ].map((s, i) => (
              <p key={s}>
                <b>0{i + 1}</b>
                {s}
              </p>
            ))}
          </div>
        </section>
        <footer>
          © TakeTwo <a href="/terms-of-service">Terms</a>
          <a href="/privacy-policy">Privacy</a>
          <a href="/contact">Support</a>
        </footer>
      </main>
    </div>
  );
}
