import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'

export type PersonPoint = { x: number; y: number; confidence: number }

let landmarker: PoseLandmarker | null = null

export async function createPoseTracker(maxPeople: number) {
  // Serve the WASM files locally. The postinstall script copies the exact
  // package-version files into public/mediapipe/wasm, avoiding CDN path/version issues.
  const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm')
  const commonOptions = {
    baseOptions: {
      modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    },
    runningMode: 'VIDEO' as const,
    numPoses: maxPeople,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.45,
  }
  try {
    landmarker = await PoseLandmarker.createFromOptions(vision, {
      ...commonOptions,
      baseOptions: { ...commonOptions.baseOptions, delegate: 'GPU' },
    })
  } catch (gpuError) {
    console.warn('MediaPipe GPU delegate unavailable; retrying on CPU.', gpuError)
    landmarker = await PoseLandmarker.createFromOptions(vision, {
      ...commonOptions,
      baseOptions: { ...commonOptions.baseOptions, delegate: 'CPU' },
    })
  }
  return landmarker
}

export function detectPeople(video: HTMLVideoElement, timestamp: number): PersonPoint[] {
  if (!landmarker || video.readyState < 2 || video.videoWidth === 0) return []
  const result = landmarker.detectForVideo(video, timestamp)
  return (result.landmarks ?? []).map((landmarks) => {
    const left = landmarks[23]
    const right = landmarks[24]
    const nose = landmarks[0]
    const center = left && right ? (left.x + right.x) / 2 : nose?.x ?? 0.5
    const y = left && right ? (left.y + right.y) / 2 : nose?.y ?? 0.5
    const confidence = Math.min(left?.visibility ?? 1, right?.visibility ?? 1)
    return { x: 1 - center, y, confidence }
  }).filter(person => person.confidence > 0.15)
}

export function closePoseTracker() {
  landmarker?.close()
  landmarker = null
}