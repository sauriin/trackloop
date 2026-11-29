"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Footprints,
  Play,
  RefreshCw,
  Smartphone,
  Square,
} from "lucide-react";
import { useFitness } from "@/components/fitness-provider";
import { useToast } from "@/components/toast-provider";

type DeviceMotionEventWithPermission = typeof DeviceMotionEvent & {
  requestPermission?: () => Promise<"granted" | "denied">;
};

const STEP_THRESHOLD = 1.65;
const MIN_STEP_GAP_MS = 280;
const AUTO_COMMIT_BATCH = 10;

export function WalkTracker() {
  const { addSteps, syncStepsNow } = useFitness();
  const { showToast } = useToast();

  const [walking, setWalking] = useState(false);
  const [sessionSteps, setSessionSteps] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [sensorStatus, setSensorStatus] = useState<string>("");
  const [showAutoSetup, setShowAutoSetup] = useState(false);
  const [testingSync, setTestingSync] = useState(false);
  const [origin, setOrigin] = useState("http://localhost:3000");

  const sessionStepsRef = useRef(0);
  const uncommittedRef = useRef(0);
  const lastStepAtRef = useRef(0);
  const gravityRef = useRef({ x: 0, y: 0, z: 9.81, initialized: false });
  const prevMagRef = useRef(0);
  const risingRef = useRef(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  // Timer while Walk Mode is active
  useEffect(() => {
    if (!walking) return;
    const timer = window.setInterval(() => {
      setElapsedSec((sec) => sec + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [walking]);

  // Accelerometer step detection while Walk Mode is active
  useEffect(() => {
    if (!walking) return;

    function recordDetectedStep() {
      sessionStepsRef.current += 1;
      uncommittedRef.current += 1;
      setSessionSteps(sessionStepsRef.current);

      if (uncommittedRef.current >= AUTO_COMMIT_BATCH) {
        const batch = uncommittedRef.current;
        uncommittedRef.current = 0;
        addSteps(batch);
      }
    }

    function onMotion(event: DeviceMotionEvent) {
      const accel = event.acceleration ?? event.accelerationIncludingGravity;
      if (!accel) return;
      const x = accel.x ?? 0;
      const y = accel.y ?? 0;
      const z = accel.z ?? 0;

      let dynamicMag = 0;
      if (event.acceleration && (x !== 0 || y !== 0 || z !== 0)) {
        dynamicMag = Math.hypot(x, y, z);
      } else {
        // High-pass filter to remove gravity when only accelerationIncludingGravity is available
        const g = gravityRef.current;
        if (!g.initialized) {
          g.x = x;
          g.y = y;
          g.z = z;
          g.initialized = true;
        }
        const alpha = 0.85;
        g.x = alpha * g.x + (1 - alpha) * x;
        g.y = alpha * g.y + (1 - alpha) * y;
        g.z = alpha * g.z + (1 - alpha) * z;
        dynamicMag = Math.hypot(x - g.x, y - g.y, z - g.z);
      }

      const prev = prevMagRef.current;
      prevMagRef.current = dynamicMag;

      if (dynamicMag > prev && dynamicMag > STEP_THRESHOLD) {
        risingRef.current = true;
      } else if (risingRef.current && dynamicMag < prev) {
        risingRef.current = false;
        const now = Date.now();
        if (now - lastStepAtRef.current >= MIN_STEP_GAP_MS) {
          lastStepAtRef.current = now;
          recordDetectedStep();
        }
      }
    }

    window.addEventListener("devicemotion", onMotion);
    return () => {
      window.removeEventListener("devicemotion", onMotion);
    };
  }, [walking, addSteps]);

  async function startWalk() {
    if (typeof window === "undefined" || !("DeviceMotionEvent" in window)) {
      setSensorStatus("Motion sensor unavailable in this browser — use Android background sync below.");
      return;
    }

    const dm = DeviceMotionEvent as DeviceMotionEventWithPermission;
    if (typeof dm.requestPermission === "function") {
      try {
        const perm = await dm.requestPermission();
        if (perm !== "granted") {
          setSensorStatus("Motion permission denied. Allow Motion & Orientation access in browser settings.");
          return;
        }
      } catch {
        setSensorStatus("Could not request motion sensor permission.");
        return;
      }
    }

    try {
      if ("wakeLock" in navigator) {
        wakeLockRef.current = await navigator.wakeLock.request("screen");
      }
    } catch {
      // Optional wake lock.
    }

    sessionStepsRef.current = 0;
    uncommittedRef.current = 0;
    lastStepAtRef.current = 0;
    gravityRef.current.initialized = false;
    prevMagRef.current = 0;
    risingRef.current = false;
    setSessionSteps(0);
    setElapsedSec(0);
    setSensorStatus("Counting steps from your phone's motion sensor…");
    setWalking(true);
  }

  function stopWalk() {
    setWalking(false);
    const remaining = uncommittedRef.current;
    uncommittedRef.current = 0;
    if (remaining > 0) {
      addSteps(remaining);
    }
    if (wakeLockRef.current) {
      void wakeLockRef.current.release().catch(() => undefined);
      wakeLockRef.current = null;
    }
    const total = sessionStepsRef.current;
    setSensorStatus(
      total > 0
        ? `Added ${total.toLocaleString()} steps from your walk.`
        : "Stopped. (Tip: desktop browsers have no motion sensor — open on mobile or use Android auto-sync below.)",
    );
    if (total > 0) {
      showToast(`Walk saved: +${total.toLocaleString()} steps`);
    }
  }

  async function testAutoSteps() {
    setTestingSync(true);
    try {
      const res = await fetch("/api/fitness/steps", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ delta: 250 }),
      });
      if (!res.ok) {
        showToast("Could not send test steps");
        return;
      }
      await syncStepsNow();
    } finally {
      setTestingSync(false);
    }
  }

  const mins = Math.floor(elapsedSec / 60);
  const secs = String(elapsedSec % 60).padStart(2, "0");
  const approxKm = (sessionSteps * 0.00075).toFixed(2);
  const stepsWebhookUrl = `${origin}/api/fitness/steps`;

  return (
    <section className="space-y-4 rounded-2xl border border-emerald-400/25 bg-gradient-to-br from-emerald-500/12 via-panel/85 to-teal-500/10 p-4 backdrop-blur-xl sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={`grid size-10 shrink-0 place-items-center rounded-xl ${
              walking
                ? "animate-pulse bg-emerald-400 text-canvas"
                : "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30"
            }`}
          >
            <Footprints className="size-5" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-white sm:text-base">
              Walk counter &amp; auto-steps
            </h2>
            <p className="text-xs text-muted">
              {walking
                ? `${sessionSteps.toLocaleString()} steps · ${mins}:${secs} · ~${approxKm} km`
                : "Count steps live while walking or sync automatically from Android."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {walking ? (
            <button
              type="button"
              onClick={stopWalk}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-rose-400"
            >
              <Square className="size-3.5 fill-current" /> Stop &amp; save
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startWalk()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 px-3.5 py-2 text-xs font-bold text-canvas transition-opacity hover:opacity-90"
            >
              <Play className="size-3.5 fill-current" /> Start live walk
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAutoSetup((open) => !open)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
              showAutoSetup
                ? "brand-soft text-white"
                : "border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/[0.1]"
            }`}
          >
            <Smartphone className="size-3.5" />
            {showAutoSetup ? "Hide Android sync" : "Auto-sync Android steps"}
          </button>
          <button
            type="button"
            onClick={() => void syncStepsNow()}
            title="Sync incoming steps"
            className="grid size-8 place-items-center rounded-xl border border-white/15 bg-white/[0.05] text-muted hover:text-white"
          >
            <RefreshCw className="size-3.5" />
          </button>
        </div>
      </div>

      {walking ? (
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-emerald-400/25 bg-canvas/60 p-3 text-center">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted">Walk steps</p>
            <p className="mt-0.5 text-lg font-extrabold tabular-nums text-emerald-300">
              {sessionSteps.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted">Time</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-white">
              {mins}:{secs}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted">Distance</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-teal-200">
              {approxKm} km
            </p>
          </div>
        </div>
      ) : null}

      {sensorStatus ? (
        <p className="flex items-center gap-2 text-xs text-emerald-200">
          <Activity className="size-3.5 shrink-0" />
          {sensorStatus}
        </p>
      ) : null}

      {showAutoSetup ? (
        <div className="animate-float-in space-y-3 rounded-xl border border-white/10 bg-canvas/70 p-3.5 text-xs leading-relaxed text-muted">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-white">
              Automatic pocket step-counting via Android MacroDroid:
            </p>
            <button
              type="button"
              disabled={testingSync}
              onClick={() => void testAutoSteps()}
              className="brand-gradient rounded-lg px-2.5 py-1 text-[11px] font-bold text-canvas disabled:opacity-50"
            >
              {testingSync ? "Syncing…" : "Test +250 auto-steps"}
            </button>
          </div>
          <p>
            Browsers suspend web pages when your phone locks, so for automatic all-day pocket
            counting use MacroDroid&apos;s hardware Step Counter trigger:
          </p>
          <ol className="list-inside list-decimal space-y-1">
            <li>
              In <strong className="text-slate-200">MacroDroid → Add Macro</strong>, add Trigger:{" "}
              <strong className="text-slate-200">Sensor → Step Counter</strong> (e.g.{" "}
              <em>Every 250 steps</em>).
            </li>
            <li>
              Add Action: <strong className="text-slate-200">HTTP Request (POST)</strong> to{" "}
              <code className="font-mono text-emerald-300">{stepsWebhookUrl}</code>
            </li>
            <li>
              Content Type: <code className="font-mono">application/json</code> · Body:{" "}
              <code className="font-mono text-slate-200">{`{"delta": 250}`}</code>
            </li>
            <li>
              <span className="italic">
                (Optional if you set <code className="font-mono">EXPENSE_INGEST_KEY</code>)
              </span>
              : add header <code className="font-mono">x-ingest-key</code> or{" "}
              <code className="font-mono">?key=...</code>.
            </li>
          </ol>
        </div>
      ) : null}
    </section>
  );
}
