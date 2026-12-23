import { FilesetResolver, ObjectDetector } from "@mediapipe/tasks-vision";

export type PersonPoint = {
  id: number;
  x: number;
  y: number;
  depth: number;
  confidence: number;
};

type Track = {
  id: number;
  x: number;
  y: number;
  depth: number;
  confidence: number;
  lastSeen: number;
  missedFrames: number;
};

let detector: ObjectDetector | null = null;
let tracks: Track[] = [];
let nextTrackId = 1;

const LOST_GRACE_MS = 800;
const MATCH_DISTANCE = 0.16;
const POSITION_SMOOTHING = 0.45;
const MIN_CONFIDENCE = 0.3;

export async function createPoseTracker(maxPeople: number) {
  const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");

  const options = {
    baseOptions: {
      modelAssetPath:
        "/models/efficientdet_lite0.tflite",
      delegate: "GPU" as const,
    },
    runningMode: "VIDEO" as const,
    maxResults: maxPeople,
    scoreThreshold: MIN_CONFIDENCE,
    categoryAllowlist: ["person"],
  };

  try {
    detector = await ObjectDetector.createFromOptions(vision, options);
  } catch (gpuError) {
    console.warn("Object detector GPU unavailable, retrying on CPU.", gpuError);

    detector = await ObjectDetector.createFromOptions(vision, {
      ...options,
      baseOptions: {
        ...options.baseOptions,
        delegate: "CPU",
      },
    });
  }

  tracks = [];
  nextTrackId = 1;

  return detector;
}

export function detectPeople(
  video: HTMLVideoElement,
  timestamp: number,
): PersonPoint[] {
  if (!detector || video.readyState < 2 || video.videoWidth === 0) {
    return [];
  }

  const result = detector.detectForVideo(video, timestamp);

  const detections = (result.detections ?? [])
    .map((detection) => {
      const box = detection.boundingBox;
      const category = detection.categories?.[0];

      if (!box || !category) return null;

      const centerX = (box.originX + box.width / 2) / video.videoWidth;

      const centerY = (box.originY + box.height / 2) / video.videoHeight;

      const normalizedHeight = box.height / video.videoHeight;

      // Relative depth: smaller person = farther away.
      const depth = Math.max(0, Math.min(1, (normalizedHeight - 0.15) / 0.7));

      return {
        x: 1 - centerX,
        y: centerY,
        depth,
        confidence: category.score,
      };
    })
    .filter(
      (person): person is NonNullable<typeof person> =>
        person !== null && person.confidence >= MIN_CONFIDENCE,
    );

  const matchedTrackIds = new Set<number>();

  // Match each detection with the closest existing track.
  for (const detection of detections) {
    let bestTrack: Track | null = null;
    let bestDistance = MATCH_DISTANCE;

    for (const track of tracks) {
      if (matchedTrackIds.has(track.id)) continue;

      const dx = detection.x - track.x;
      const dy = detection.y - track.y;

      const distance = Math.hypot(dx, dy);

      if (distance < bestDistance) {
        bestDistance = distance;
        bestTrack = track;
      }
    }

    if (bestTrack) {
      bestTrack.x += (detection.x - bestTrack.x) * POSITION_SMOOTHING;

      bestTrack.y += (detection.y - bestTrack.y) * POSITION_SMOOTHING;

      bestTrack.depth +=
        (detection.depth - bestTrack.depth) * POSITION_SMOOTHING;

      bestTrack.confidence = detection.confidence;
      bestTrack.lastSeen = timestamp;
      bestTrack.missedFrames = 0;

      matchedTrackIds.add(bestTrack.id);
    } else {
      const newTrack: Track = {
        id: nextTrackId++,
        ...detection,
        lastSeen: timestamp,
        missedFrames: 0,
      };

      tracks.push(newTrack);
      matchedTrackIds.add(newTrack.id);
    }
  }

  // Keep temporarily lost people alive to prevent flickering.
  tracks = tracks.filter((track) => {
    if (!matchedTrackIds.has(track.id)) {
      track.missedFrames++;
    }

    return timestamp - track.lastSeen < LOST_GRACE_MS;
  });

  return tracks.map((track) => ({
    id: track.id,
    x: track.x,
    y: track.y,
    depth: track.depth,
    confidence: track.confidence,
  }));
}

export function closePoseTracker() {
  detector?.close();
  detector = null;
  tracks = [];
  nextTrackId = 1;
}
