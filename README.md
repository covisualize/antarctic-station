# Antarctic station blizzard (three.js)

Procedural first-person blizzard walk-through, built to match a three.js community demo.

## Run
```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1      # serves http://localhost:8080/
```
Open http://localhost:8080/ — click to enter. WASD move, mouse look, Shift run, Q cycles quality (Low / Medium / High), Esc releases the cursor (guided walk resumes).

## Layout
- `src/fog.js` height-aware fog (import first) · `src/materials.js` snow-caking shader, glows, helpers
- `src/world.js` terrain/sky/lights · `src/snow.js` streaks + ground blizzard · `src/post.js` bloom/grain/vignette
- `src/tractor.js`, `src/station.js`, `src/props.js` assets · `src/rig.js` camera · `src/audio.js` sound + narration

## Optional ElevenLabs narration
In the browser console: `localStorage.elevenKey = 'YOUR_KEY'` (optional `localStorage.elevenVoice = '<voice id>'`). Falls back to browser speech.

## Debug / screenshots
`?shot=1&t=5&cam=x,y,z,yaw,pitch` fixes the camera and hides UI; `tools/shot.ps1` renders it in headless Edge. `?snowA=3` boosts snow alpha.
