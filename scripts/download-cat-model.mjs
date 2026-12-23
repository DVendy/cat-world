import { access, mkdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const destination = resolve('public/models/animal_cat.glb')
const source = 'https://raw.githubusercontent.com/Vuena/free-low-poly-animals-cc0/main/GLB/animal_cat.glb'

try {
  await access(destination)
  const existing = await stat(destination)
  if (existing.size > 100_000) {
    console.log('Vuena cat model already exists; skipping download.')
    process.exit(0)
  }
} catch {
  // The model has not been downloaded yet.
}

await mkdir(dirname(destination), { recursive: true })
console.log('Downloading Vuena CC0 animated cat model...')
const response = await fetch(source, { headers: { 'user-agent': 'cat-world-kiosk/1.0' } })
if (!response.ok) {
  throw new Error(`Cat model download failed (${response.status} ${response.statusText}) from ${source}`)
}
const bytes = new Uint8Array(await response.arrayBuffer())
if (bytes.byteLength < 100_000 || new TextDecoder().decode(bytes.slice(0, 4)) !== 'glTF') {
  throw new Error('Downloaded cat model is not a valid GLB file.')
}
const temporary = `${destination}.download`
await writeFile(temporary, bytes)
await rm(destination, { force: true })
await rename(temporary, destination)
console.log(`Saved Vuena cat model (${(bytes.byteLength / 1024).toFixed(0)} KB) to public/models/animal_cat.glb`)
