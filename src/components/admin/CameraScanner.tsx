"use client";

import { useEffect, useRef, useState } from "react";

export type CameraError = "permission" | "unavailable";

/**
 * Live camera preview that reads barcodes (EAN, UPC, Code 128 and QR
 * among others) with ZXing in the browser, so it works in Safari on
 * iPhone as well as Chrome on Android. A code held in front of the
 * camera reads once; it reads again only after leaving the view.
 */
export function CameraScanner({
  onDetected,
  onError,
}: {
  onDetected: (code: string) => void;
  onError: (error: CameraError) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onDetectedRef = useRef(onDetected);
  const onErrorRef = useRef(onError);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    onDetectedRef.current = onDetected;
    onErrorRef.current = onError;
  });

  useEffect(() => {
    let stopped = false;
    let controls: { stop: () => void } | null = null;
    let last = { code: "", at: 0 };

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        onErrorRef.current("unavailable");
        return;
      }
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 150 });
        const started = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } }, audio: false },
          videoRef.current ?? undefined,
          (result) => {
            if (!result) return;
            const code = result.getText();
            const now = Date.now();
            // A code still in view keeps refreshing `at`, so it only counts
            // again after it has been out of sight for a moment.
            const repeat = code === last.code && now - last.at < 1200;
            last = { code, at: now };
            if (repeat) return;
            navigator.vibrate?.(60);
            setFlash(true);
            setTimeout(() => setFlash(false), 250);
            onDetectedRef.current(code);
          }
        );
        if (stopped) started.stop();
        else controls = started;
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        onErrorRef.current(name === "NotAllowedError" || name === "SecurityError" ? "permission" : "unavailable");
      }
    }
    void start();

    return () => {
      stopped = true;
      controls?.stop();
    };
  }, []);

  return (
    <div className="relative overflow-hidden rounded-lg bg-black">
      <video ref={videoRef} muted playsInline className="aspect-[4/3] w-full object-cover" />
      {/* Aiming guide */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-md border-2 transition-colors ${
          flash ? "border-green-400 bg-green-400/20" : "border-white/80"
        }`}
      />
    </div>
  );
}
