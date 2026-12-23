import {
  Camera,
  CameraOff,
  Cat,
  Maximize,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { createBallSystem } from "./ballPhysics";
import {
  CatAvatar,
  createAvatar,
  createWorld,
  disposeCatModel,
  loadCatModel,
  type CatModel,
} from "./catWorld";
import type { PersonPoint } from "./vision";
import { closePoseTracker, createPoseTracker, detectPeople } from "./vision";

const MAX_LIMIT = 20;

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const avatarsRef = useRef<CatAvatar[]>([]);
  const renderRafRef = useRef<number>(0);
  const detectRafRef = useRef<number>(0);
  const streamRef = useRef<MediaStream | null>(null);
  const trackerReadyRef = useRef(false);
  const lastDetectRef = useRef(0);
  const trackSlotsRef = useRef<Map<number, number>>(new Map());

  const [maxCats, setMaxCats] = useState(10);
  const [detected, setDetected] = useState(0);
  const [cameraOn, setCameraOn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(
    "Start the camera to bring your cats to life.",
  );
  const [error, setError] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [demoMode, setDemoMode] = useState(false);

  const peopleRef = useRef<PersonPoint[]>([]);
  const demoStartRef = useRef(0);

  const resize = useCallback(() => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;

    if (!canvas || !renderer) return;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    renderer.setSize(width, height, false);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new THREE.Scene();
    createWorld(scene);

    const ballSystem = createBallSystem(scene);

    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 100);
    camera.position.set(0, 5.1, 11.7);
    camera.lookAt(0, 1.15, -3.5);

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    rendererRef.current = renderer;

    let disposed = false;
    let catModel: CatModel | null = null;
    let avatars: CatAvatar[] = [];

    // Load the rigged GLB once, then create independent skinned clones for each
    // tracked visitor. The model is served locally from /public/models.
    void loadCatModel()
      .then((template) => {
        if (disposed) {
          disposeCatModel(template);
          return;
        }

        catModel = template;

        avatars = Array.from({ length: MAX_LIMIT }, (_, i) => {
          const avatar = createAvatar(i, template);
          avatar.group.visible = false;
          scene.add(avatar.group);
          return avatar;
        });

        avatarsRef.current = avatars;
        setMessage("Cat model ready. Step into the frame!");
      })
      .catch((reason) => {
        if (disposed) return;

        const detail =
          reason instanceof Error ? reason.message : String(reason);

        console.error("Unable to load Vuena cat model:", reason);
        setError(detail);
        setMessage(
          "Could not load the cat model. Check the model download and refresh.",
        );
      });

    const clock = new THREE.Clock();
    let elapsed = 0;

    const render = () => {
      renderRafRef.current = requestAnimationFrame(render);

      const delta = Math.min(clock.getDelta(), 0.05);
      elapsed += delta;

      avatars.forEach((avatar) => avatar.update(delta, elapsed));

      // Update ball physics and cat collisions.
      ballSystem.update(delta, avatars);

      renderer.render(scene, camera);
    };

    render();

    const onResize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;

      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();

      resize();
    };

    window.addEventListener("resize", onResize);
    onResize();

    return () => {
      cancelAnimationFrame(renderRafRef.current);
      cancelAnimationFrame(detectRafRef.current);

      window.removeEventListener("resize", onResize);

      disposed = true;
      ballSystem.dispose();
      renderer.dispose();
      rendererRef.current = null;

      avatars.forEach((avatar) => scene.remove(avatar.group));
      avatarsRef.current = [];

      if (catModel) disposeCatModel(catModel);
    };
  }, [resize]);

  const applyPeople = useCallback(
    (people: PersonPoint[]) => {
      const active = people.slice(0, maxCats);
      const activeIds = new Set(active.map((person) => person.id));

      // Release slots belonging to people who have disappeared.
      for (const [id, slot] of trackSlotsRef.current) {
        if (!activeIds.has(id)) {
          trackSlotsRef.current.delete(id);

          const avatar = avatarsRef.current[slot];
          if (avatar) avatar.group.visible = false;
        }
      }

      for (const person of active) {
        let slot = trackSlotsRef.current.get(person.id);

        // Assign a free cat to newly detected visitors.
        if (slot === undefined) {
          const usedSlots = new Set(trackSlotsRef.current.values());

          slot = avatarsRef.current.findIndex(
            (_, index) => !usedSlots.has(index),
          );

          if (slot === -1) continue;

          trackSlotsRef.current.set(person.id, slot);
        }

        const avatar = avatarsRef.current[slot];
        if (!avatar) continue;

        avatar.group.visible = true;

        const x = THREE.MathUtils.clamp((person.x - 0.5) * 10.5, -5.1, 5.1);

        const z = THREE.MathUtils.lerp(-8.5, 2.3, person.depth);

        avatar.setTarget(x, z);
      }

      setDetected(active.length);
    },
    [maxCats],
  );

  useEffect(() => {
    if (!cameraOn || !trackerReadyRef.current) return;

    let alive = true;

    const loop = (now: number) => {
      if (!alive) return;

      if (now - lastDetectRef.current > 90 && videoRef.current) {
        lastDetectRef.current = now;

        try {
          applyPeople(detectPeople(videoRef.current, now));
        } catch (e) {
          console.warn("Pose detection frame skipped", e);
        }
      }

      detectRafRef.current = requestAnimationFrame(loop);
    };

    detectRafRef.current = requestAnimationFrame(loop);

    return () => {
      alive = false;
      cancelAnimationFrame(detectRafRef.current);
    };
  }, [cameraOn, applyPeople]);

  // Demo mode: simulate people at different positions and depths.
  useEffect(() => {
    if (!demoMode) return;

    let id = 0;

    const tick = (now: number) => {
      const t = (now - demoStartRef.current) / 1000;

      const people = Array.from({ length: Math.min(maxCats, 3) }, (_, i) => ({
        id: i + 1,
        x: 0.5 + Math.sin(t * 0.55 + i * 2.1) * (0.2 + i * 0.035),
        y: 0.48 + Math.cos(t * 0.7 + i) * 0.1,
        depth: [0.18, 0.55, 0.9][i],
        confidence: 1,
      }));

      applyPeople(people);
      id = requestAnimationFrame(tick);
    };

    demoStartRef.current = performance.now();
    id = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(id);
  }, [demoMode, maxCats, applyPeople]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    trackSlotsRef.current.clear()

    if (videoRef.current) videoRef.current.srcObject = null;

    trackerReadyRef.current = false;
    closePoseTracker();

    setCameraOn(false);
    setDetected(0);
    setMessage("Camera stopped. Demo mode is available for testing.");

    avatarsRef.current.forEach((a) => {
      a.group.visible = false;
    });
  }, []);

  const startCamera = async () => {
    setError("");
    setLoading(true);
    setMessage("Requesting camera access…");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 },
        },
      });

      streamRef.current = stream;

      if (!videoRef.current) {
        throw new Error("Video element is not ready.");
      }

      videoRef.current.srcObject = stream;
      await videoRef.current.play();

      setMessage("Loading the on-device pose tracking model…");

      await createPoseTracker(MAX_LIMIT);

      trackerReadyRef.current = true;

      setDemoMode(false);
      setCameraOn(true);
      setMessage("Looking for people…");
    } catch (e) {
      const reason = e instanceof Error ? e.message : "Unable to start camera.";

      setError(reason);
      setMessage("Camera could not be started.");

      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    } finally {
      setLoading(false);
    }
  };

  const changeLimit = (next: number) => {
    const value = Math.max(1, Math.min(MAX_LIMIT, next));
    setMaxCats(value);
  };

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
      setFullscreen(true);
    } else {
      await document.exitFullscreen?.();
      setFullscreen(false);
    }
  };

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      closePoseTracker();
    },
    [],
  );

  return (
    <main className="app-shell">
      <div className="world-wrap">
        <canvas ref={canvasRef} className="world-canvas" />

        <video ref={videoRef} className="hidden-video" playsInline muted />

        <div className="world-vignette" />

        <header className="topbar">
          <div className="brand">
            <div className="brand-icon">
              <Cat size={21} strokeWidth={2.5} />
            </div>

            <div>
              <div className="brand-name">CAT WORLD</div>
              <div className="brand-sub">A LITTLE REALITY, A LOT MORE CUTE</div>
            </div>
          </div>

          <div className="top-actions">
            <span
              className={`live-pill ${cameraOn ? "is-live" : demoMode ? "is-demo" : ""}`}
            >
              <span />
              {cameraOn ? "CAMERA LIVE" : demoMode ? "DEMO MODE" : "STANDBY"}
            </span>

            <button
              className="icon-button"
              title="Toggle fullscreen"
              onClick={toggleFullscreen}
            >
              <Maximize size={18} />
            </button>
          </div>
        </header>

        <div className="scene-label">
          <Sparkles size={14} /> THE MEADOW
        </div>

        <div className="scene-hint">
          <div className="hint-dot" />
          {cameraOn
            ? "STEP INTO THE FRAME · YOUR CAT IS WAITING"
            : demoMode
              ? "DEMO CATS ARE EXPLORING THE MEADOW"
              : "A WORLD WHERE EVERYONE IS A CAT"}
        </div>

        <div className="bottom-hud">
          <div className="status-card">
            <div className="status-top">
              <span className="status-indicator" /> TRACKING STATUS
            </div>

            <div className="status-main">
              {cameraOn
                ? detected
                  ? `${detected} ${detected === 1 ? "CAT" : "CATS"} FOUND`
                  : "SCANNING FOR PEOPLE"
                : demoMode
                  ? `${detected} CATS EXPLORING`
                  : "READY TO PLAY"}
            </div>

            <div className="status-note">{message}</div>

            {error && <div className="error-note">{error}</div>}
          </div>

          <div className="control-panel">
            <div className="control-heading">
              <span>
                <Users size={15} /> CAT LIMIT
              </span>
              <span className="count-value">
                {maxCats.toString().padStart(2, "0")}
              </span>
            </div>

            <div className="limit-control">
              <button
                className="step-button"
                onClick={() => changeLimit(maxCats - 1)}
                disabled={maxCats <= 1}
              >
                <Minus size={16} />
              </button>

              <div className="limit-track">
                {Array.from({ length: MAX_LIMIT }, (_, i) => (
                  <span key={i} className={i < maxCats ? "active" : ""} />
                ))}
              </div>

              <button
                className="step-button"
                onClick={() => changeLimit(maxCats + 1)}
                disabled={maxCats >= MAX_LIMIT}
              >
                <Plus size={16} />
              </button>
            </div>

            <div className="control-foot">
              <span>1 CAT</span>
              <span>MAX 6</span>
            </div>
          </div>

          <div className="action-panel">
            {cameraOn ? (
              <button
                className="primary-button stop-button"
                onClick={stopCamera}
              >
                <CameraOff size={18} /> STOP CAMERA
              </button>
            ) : (
              <button
                className="primary-button"
                onClick={() => {
                  setDemoMode(false);
                  void startCamera();
                }}
                disabled={loading}
              >
                <Camera size={18} />
                {loading ? "STARTING…" : "START CAMERA"}
              </button>
            )}

            <button
              className="secondary-button"
              onClick={() => {
                if (cameraOn) stopCamera();
                setDemoMode((v) => !v);
              }}
            >
              <RotateCcw size={16} />
              {demoMode ? "EXIT DEMO" : "TRY DEMO MODE"}
            </button>
          </div>
        </div>

        <div className="footer-mark">
          BUILT FOR THE CURIOUS <span>✦</span> POWERED BY PLAY
        </div>
      </div>
    </main>
  );
}
