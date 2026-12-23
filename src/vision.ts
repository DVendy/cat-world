import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'

export type PersonPoint = {
  x: number
  y: number
  depth: number
  confidence: number
}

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
    const leftHip = landmarks[23]
    const rightHip = landmarks[24]
    const nose = landmarks[0]

    // Horizontal position and original vertical position.
    const center = leftHip && rightHip
      ? (leftHip.x + rightHip.x) / 2
      : nose?.x ?? 0.5

    const y = leftHip && rightHip
      ? (leftHip.y + rightHip.y) / 2
      : nose?.y ?? 0.5

    const confidence = Math.min(
      leftHip?.visibility ?? 1,
      rightHip?.visibility ?? 1,
    )

    // Estimate apparent body size using shoulders, hips, and torso length.
    const leftShoulder = landmarks[11]
    const rightShoulder = landmarks[12]

    const shoulderCenter = leftShoulder && rightShoulder
      ? {
          x: (leftShoulder.x + rightShoulder.x) / 2,
          y: (leftShoulder.y + rightShoulder.y) / 2,
        }
      : null

    const hipCenter = leftHip && rightHip
      ? {
          x: (leftHip.x + rightHip.x) / 2,
          y: (leftHip.y + rightHip.y) / 2,
        }
      : null

    const shoulderWidth = leftShoulder && rightShoulder
      ? Math.hypot(
          rightShoulder.x - leftShoulder.x,
          rightShoulder.y - leftShoulder.y,
        )
      : 0

    const hipWidth = leftHip && rightHip
      ? Math.hypot(
          rightHip.x - leftHip.x,
          rightHip.y - leftHip.y,
        )
      : 0

    const torsoLength = shoulderCenter && hipCenter
      ? Math.hypot(
          shoulderCenter.x - hipCenter.x,
          shoulderCenter.y - hipCenter.y,
        )
      : 0

    const apparentBodySize = Math.max(
      shoulderWidth,
      hipWidth * 0.9,
      torsoLength * 0.85,
    )

    // Relative depth: 0 = far away, 1 = close to camera.
    const depth = Math.max(
      0,
      Math.min(1, (apparentBodySize - 0.09) / 0.28),
    )

    return {
      x: 1 - center,
      y,
      depth,
      confidence,
    }
  }).filter(person => person.confidence > 0.15)
}

export function closePoseTracker() {
  landmarker?.close()
  landmarker = null
}