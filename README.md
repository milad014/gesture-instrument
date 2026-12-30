# Gesture Instrument

A browser-based, hand-gesture-controlled virtual instrument. The MVP uses MediaPipe Hand Landmarker for real-time two-hand tracking and Tone.js for low-latency synthesis.

## Current MVP

- React + TypeScript + Vite interface
- Two-hand tracking in the browser (MediaPipe Tasks Vision)
- Right-hand thumb/index pinch plays a pitch selected by hand height
- Left-hand pinch cycles Piano, Violin, Cello, and Synth voices
- Local camera processing; frames are not uploaded

> Instrument voices in this first prototype are synthesized approximations. Sample-based piano/violin/cello libraries are a planned audio-quality milestone.

## Requirements

- Node.js 20+
- Chrome or Edge recommended
- Camera permission and a secure context (localhost or HTTPS)

## Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Gesture map

| Input | Action |
|---|---|
| Right-hand pinch | Trigger a note |
| Right-hand vertical position | Select pitch from C4 to E5 |
| Left-hand pinch | Cycle instrument |
| Master volume slider | Set output level |

## Architecture

- `src/App.tsx`: camera lifecycle, MediaPipe inference, gesture mapping, and Tone.js voice management.
- `src/styles.css`: responsive dark studio UI.

## License

Project code: MIT. Third-party model assets and dependencies retain their respective licenses.
