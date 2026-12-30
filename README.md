# Gesture Instrument

A browser-based, two-hand gesture-controlled virtual instrument. The MVP uses MediaPipe Hand Landmarker for real-time tracking and SpessaSynth for sample-based SoundFont playback through the Web Audio AudioWorklet API.

## Current MVP

- React + TypeScript + Vite interface
- Two-hand tracking in the browser (MediaPipe Tasks Vision)
- Right-hand thumb/index pinch plays a note; vertical hand position selects pitch
- Left-hand pinch cycles Piano, Violin, Cello, and Synth
- FluidR3Mono General MIDI SoundFont (SF3, approximately 14 MB), served locally
- SpessaSynth AudioWorklet engine; audio is synthesized in the browser
- Master volume control
- Camera frames are processed locally and are not uploaded

## Sound engine

- `spessasynth_lib` loads `public/soundfonts/FluidR3Mono_GM.sf3` and renders audio through an AudioWorklet.
- General MIDI programs: Piano 0, Violin 40, Cello 42, Synth Lead 2 (81).
- SoundFont attribution and MIT license are in `public/soundfonts/NOTICE.txt`.
- The AudioWorklet processor is copied from the installed package into `public/spessasynth_processor.min.js` before deployment/build.

## Requirements

- Node.js 20+
- Chrome, Edge, or Firefox recommended
- Camera permission and a secure context (localhost or HTTPS)

## Development

```bash
npm install
cp node_modules/spessasynth_lib/dist/spessasynth_processor.min.js public/spessasynth_processor.min.js
npm run dev
```

## Build

```bash
cp node_modules/spessasynth_lib/dist/spessasynth_processor.min.js public/spessasynth_processor.min.js
npm run build
npm run preview
```

## Gesture map

| Input | Action |
|---|---|
| Right-hand pinch | Trigger a note |
| Right-hand vertical position | Select pitch from C4 to E5 |
| Left-hand pinch (one pinch edge) | Cycle instrument |
| Master volume slider | Set MIDI channel volume |

## Architecture

- `src/App.tsx`: camera lifecycle, MediaPipe inference, gesture mapping, and SoundFont synthesizer lifecycle.
- `src/styles.css`: responsive studio UI.
- `public/soundfonts/FluidR3Mono_GM.sf3`: local General MIDI SoundFont.
- `public/spessasynth_processor.min.js`: AudioWorklet processor.

## Licenses

- Project code: MIT.
- `spessasynth_lib`: Apache-2.0; see package license.
- FluidR3Mono SoundFont: MIT; see `public/soundfonts/NOTICE.txt`.
- MediaPipe model and other dependencies retain their respective licenses.
