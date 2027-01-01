"use client";

import jsQR from "jsqr";
import { Flashlight, FlashlightOff } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button, Note } from "@/components/ui";

interface Detector { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> }
type DetectorClass = { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };

async function makeReader(): Promise<(video: HTMLVideoElement) => Promise<string | null>> {
  const Native = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  try {
    if (Native && (await Native.getSupportedFormats()).includes("qr_code")) {
      const detector = new Native({ formats: ["qr_code"] });
      return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
    }
  } catch {} // Some browsers list the class but can't use it.
  const canvas = document.createElement("canvas");
  const draw = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (video) => {
    const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    draw.drawImage(video, 0, 0, canvas.width, canvas.height);
    const { data } = draw.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" })?.data ?? null;
  };
}

const PROBLEMS: Record<string, string> = {
  NotAllowedError: "Camera access is blocked. Allow the camera for this site in your browser's settings, then try again. You can also search by name.",
  NotFoundError: "This device has no camera. Search by name instead.",
  NotReadableError: "Another app is using the camera. Close it and try again.",
};

/**
 * Calls onCode once each time a code comes into view. A ticket held in front of the
 * camera isn't read again until it has been gone for a moment, so a guest who was just
 * let in never turns into "already in" on the next frame.
 */
export function Camera({ onCode, facing = "environment", className }: { onCode: (text: string) => void; facing?: "environment" | "user"; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [live, setLive] = useState(false);
  const [torch, setTorch] = useState<{ track: MediaStreamTrack; on: boolean } | null>(null);
  const found = useEffectEvent(onCode);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setProblem("This browser can't use the camera here. Open the page over https, or search by name.");
      try {
        const [media, read] = await Promise.all([
          navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } }),
          makeReader(),
        ]);
        stream = media;
        if (stopped) return release();
        const el = video.current!;
        el.srcObject = media;
        await el.play();
        setLive(true);
        const track = media.getVideoTracks()[0];
        if ((track.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setTorch({ track, on: false });

        let last = "";
        let seen = 0;
        const tick = async () => {
          if (stopped) return;
          if (el.readyState >= 2 && !document.hidden) {
            const text = await read(el).catch(() => null);
            if (stopped) return;
            const now = Date.now();
            if (text) {
              if (text !== last || now - seen > 2000) found(text);
              last = text;
              seen = now;
            }
          }
          timer = setTimeout(tick, 90);
        };
        void tick();
      } catch (error) {
        release();
        if (!stopped) setProblem(PROBLEMS[(error as Error).name] ?? "The camera didn't start. Try again, or search by name.");
      }
    };
    void start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      release();
      setLive(false);
      setTorch(null);
    };
  }, [facing, attempt]);

  if (problem) return <Note tone="stop" action={<Button onClick={() => { setProblem(""); setAttempt(attempt + 1); }}>Try again</Button>}>{problem}</Note>;
  return (
    <div className={`relative overflow-hidden rounded-lg bg-black ${className ?? ""}`}>
      <video ref={video} muted playsInline aria-label="Camera view" className={`size-full object-cover ${facing === "user" ? "-scale-x-100" : ""}`} />
      <div aria-hidden className="absolute left-1/2 top-1/2 aspect-square w-[min(62%,16rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border-4 border-signal" />
      {!live && <p role="status" className="absolute inset-0 grid place-items-center text-white">Starting the camera</p>}
      {torch && (
        <button
          type="button" aria-pressed={torch.on} aria-label="Torch" className="btn absolute bottom-3 right-3 bg-black/70 text-white"
          onClick={async () => {
            const on = !torch.on;
            await torch.track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).then(() => setTorch({ ...torch, on })).catch(() => setTorch(null));
          }}
        >{torch.on ? <FlashlightOff className="size-5" aria-hidden /> : <Flashlight className="size-5" aria-hidden />}</button>
      )}
    </div>
  );
}
