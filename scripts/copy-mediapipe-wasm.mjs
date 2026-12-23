import { cp, mkdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'

const source = resolve('node_modules/@mediapipe/tasks-vision/wasm')
const destination = resolve('public/mediapipe/wasm')

await mkdir(resolve('public/mediapipe'), { recursive: true })
await rm(destination, { recursive: true, force: true })
await cp(source, destination, { recursive: true })
console.log('Copied MediaPipe Vision WASM files to public/mediapipe/wasm')
