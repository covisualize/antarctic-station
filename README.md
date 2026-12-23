# Antarctic station blizzard (three.js)

Procedural first-person blizzard walk-through, built to match a three.js community demo.

## Run
```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1      # serves http://localhost:8080/
```
Open http://localhost:8080/ — click to enter. WASD move, mouse look, Shift run, Q cycles quality (Low / Medium / High), Esc releases the cursor (guided walk resumes).

On phones and tablets, tap **Explore**. Use the left thumbstick to walk and drag the scene with another finger to look around. **Tour** returns to the guided walk, and **Explore** resumes manual control. Both orientations are supported. Touch devices start on Low; the Quality button changes the preset. A WebGL 2 browser is required.

On macOS/Linux (or Windows with Python), `python3 -m http.server 8080` also works. The static site is hosted at <https://covisualize.github.io/antarctic-station/>. GitHub Pages already publishes from `main`; no build step is required.

## Layout
- `src/fog.js` height-aware fog (import first) · `src/materials.js` snow-caking shader, glows, helpers
- `src/world.js` terrain/sky/lights · `src/snow.js` streaks + ground blizzard · `src/post.js` bloom/grain/vignette
- `src/tractor.js`, `src/station.js`, `src/props.js` assets · `src/rig.js` camera · `src/audio.js` sound + narration

## Rendering

The bundled 1K HDRI is [Snow Field 2 by Sergej Majboroda](https://polyhaven.com/a/snow_field_2) (CC0). Three.js prefilters it for diffuse lighting and roughness-dependent reflections. The parked tractor also gets a local reflection probe on Medium and High. The sky dome stays visible through the storm.

- `src/lighting.js` controls the environment and cached directional shadows. Rebuild the shadow map if moving large static objects at runtime.
- `src/surfaces.js` derives normal and roughness maps for solid materials. Snow streaks, mist and glows use transparent shaders.
- `src/temporal.js` resolves contact shade, camera and flag motion, temporal AA and shutter blur before bloom and AgX output in `src/post.js`.

Low skips temporal passes and bloom. Devices without half-float render targets use hemisphere lighting and an 8-bit target for the final lens pass.

## Optional ElevenLabs narration
In the browser console: `localStorage.elevenKey = 'YOUR_KEY'` (optional `localStorage.elevenVoice = '<voice id>'`). Falls back to browser speech.

## Tests

Run `node --test` with Node.js 22+ to check touch input and cancellation.

## Debug / screenshots
`?shot=1&t=5&cam=x,y,z,yaw,pitch` fixes the camera and hides UI; `tools/shot.ps1` renders it in headless Edge. `?snowA=3` boosts snow alpha.
