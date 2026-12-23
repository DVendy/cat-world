# Cat World Kiosk

A Vite + React + TypeScript + Three.js kiosk demo. It renders a procedural low-poly meadow and up to six procedural 3D cat avatars. MediaPipe Pose Landmarker detects people from a hidden webcam feed and maps each person's hip-center position into the 3D world.

## Requirements

- Node.js 20.19+ or 22.12+
- A modern Chromium-based browser recommended
- Camera permission
- HTTPS when deployed (localhost is also treated as a secure context)
- Internet access on first load for the MediaPipe WASM runtime and pose model

## Run locally

```bash
npm install
npm run dev
```

Open the local URL shown by Vite. Click **Start Camera** and allow camera access. Click **Try Demo Mode** to preview the world and animated cats without a camera.

## Production build

```bash
npm run build
npm run preview
```

Deploy the contents of `dist/` to any static web host. The host must serve the app over HTTPS for camera access.

## Kiosk notes

- Default cat limit: 3. The control can be changed from 1 to 6.
- Camera frames are processed locally in the browser. The video element is hidden and video is not uploaded by this app.
- The pose model is downloaded from Google Cloud Storage. MediaPipe automatically loads its version-matched WASM runtime from its official CDN on first use.
- `delegate: "GPU"` is selected for MediaPipe. If a target device has GPU delegate issues, change it to `"CPU"` in `src/vision.ts`.
- Pose tracking is throttled to roughly 11 FPS to leave GPU/CPU headroom for Three.js rendering.
- This is a position-following prototype, not full skeletal retargeting. Cats move to the detected person's horizontal and approximate depth position, with procedural idle/walk animation. Arms and legs do not yet mirror a person's exact pose.
- For a stable event setup, test the exact kiosk browser, camera permissions, lighting, distance, and number of visitors in advance.

## How it works

- `src/catWorld.ts`: creates the low-poly cat geometry and meadow environment procedurally with Three.js. No external GLB assets are required.
- `src/vision.ts`: initializes MediaPipe Pose Landmarker and returns detected person positions.
- `src/App.tsx`: camera lifecycle, configurable cat limit, demo mode, and scene integration.

## Troubleshooting

- **Camera unavailable:** use `localhost` or HTTPS, check browser permissions, and close other apps using the camera.
- **No people detected:** improve lighting, move farther back so the upper body and hips are visible, and make sure the camera can see the visitor.
- **Slow performance:** lower the camera resolution in `src/App.tsx`, lower the renderer pixel ratio in `src/App.tsx`, or change MediaPipe's delegate to CPU if GPU initialization fails.
- **Model download blocked:** allow access to MediaPipe’s official WASM CDN and `storage.googleapis.com` on the kiosk network.


### MediaPipe WASM files

The `postinstall` script copies the WASM files from the installed `@mediapipe/tasks-vision` package into `public/mediapipe/wasm`. If you change the MediaPipe package version, run `npm install` again so the matching runtime files are copied.
