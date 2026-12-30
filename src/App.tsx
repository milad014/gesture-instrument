import { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import * as Tone from 'tone';
import { Activity, Camera, CameraOff, CircleHelp, Hand, Music2, Pause, Play, Volume2, Waves } from 'lucide-react';

type Instrument = 'Piano' | 'Violin' | 'Cello' | 'Synth';
type HandData = { label: string; x: number; y: number; pinch: number; detected: boolean };
const INSTRUMENTS: Instrument[] = ['Piano', 'Violin', 'Cello', 'Synth'];
const NOTES = ['C4','D4','E4','G4','A4','C5','D5','E5'];
const SAMPLE_BASE = 'https://nbrosowsky.github.io/tonejs-instruments/samples';
const SAMPLE_MAP: Record<'Piano' | 'Violin' | 'Cello', Record<string, string>> = {
  Piano: { C3: 'C3.mp3', E3: 'E3.mp3', G3: 'G3.mp3', C4: 'C4.mp3', E4: 'E4.mp3', G4: 'G4.mp3', C5: 'C5.mp3', E5: 'E5.mp3', G5: 'G5.mp3', C6: 'C6.mp3' },
  Violin: { G3: 'G3.mp3', C4: 'C4.mp3', E4: 'E4.mp3', G4: 'G4.mp3', A4: 'A4.mp3', C5: 'C5.mp3', E5: 'E5.mp3', G5: 'G5.mp3', A5: 'A5.mp3', C6: 'C6.mp3', E6: 'E6.mp3', G6: 'G6.mp3', A6: 'A6.mp3', C7: 'C7.mp3' },
  Cello: { C2: 'C2.mp3', D2: 'D2.mp3', E2: 'E2.mp3', G2: 'G2.mp3', A2: 'A2.mp3', C3: 'C3.mp3', D3: 'D3.mp3', E3: 'E3.mp3', G3: 'G3.mp3', A3: 'A3.mp3', C4: 'C4.mp3', D4: 'D4.mp3', E4: 'E4.mp3', G4: 'G4.mp3', A4: 'A4.mp3' },
};
const initialHand: HandData = { label: '—', x: .5, y: .5, pinch: 1, detected: false };

function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const synthRef = useRef<Tone.Sampler | Tone.PolySynth | null>(null);
  const reverbRef = useRef<Tone.Reverb | null>(null);
  const volumeRef = useRef(72);
  const soundingRef = useRef<string | null>(null);
  const lastSwitchRef = useRef(0);
  const [cameraOn, setCameraOn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [soundStatus, setSoundStatus] = useState('Tap an instrument to load its sound');
  const [error, setError] = useState('');
  const [instrument, setInstrument] = useState<Instrument>('Piano');
  const [hands, setHands] = useState<[HandData, HandData]>([initialHand, initialHand]);
  const [volume, setVolume] = useState(72);
  const [note, setNote] = useState('—');

  const buildSynth = useCallback(async (kind: Instrument) => {
    await Tone.start();
    synthRef.current?.releaseAll();
    synthRef.current?.dispose();
    if (!reverbRef.current) {
      reverbRef.current = new Tone.Reverb({ decay: 2.8, wet: .16 }).toDestination();
      await reverbRef.current.generate();
    }
    const common = { volume: Tone.gainToDb(Math.max(.001, volumeRef.current / 100)) };
    if (kind === 'Synth') {
      const voice = new Tone.PolySynth(Tone.Synth, { ...common, oscillator: { type: 'fatsawtooth', count: 3, spread: 18 }, envelope: { attack: .04, decay: .2, sustain: .65, release: .4 } });
      voice.connect(reverbRef.current);
      synthRef.current = voice;
      setSoundStatus('Synth ready');
      return;
    }
    setSoundStatus(`Loading ${kind} samples…`);
    const sampler = new Tone.Sampler(SAMPLE_MAP[kind], {
      baseUrl: `${SAMPLE_BASE}/${kind.toLowerCase()}/`,
      release: kind === 'Piano' ? 1.1 : 1.6,
      onload: () => { if (synthRef.current === sampler) setSoundStatus(`${kind} samples ready`); },
      onerror: () => { if (synthRef.current === sampler) setSoundStatus(`Could not load ${kind} samples`); },
    });
    sampler.connect(reverbRef.current);
    synthRef.current = sampler;
  }, []);

  const stopNote = useCallback(() => {
    if (soundingRef.current && synthRef.current) synthRef.current.triggerRelease(soundingRef.current);
    soundingRef.current = null;
    setNote('—');
  }, []);

  const startCamera = useCallback(async () => {
    setError(''); setLoading(true);
    void buildSynth(instrument);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 1280, height: 720 }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      const vision = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm');
      landmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', delegate: 'GPU' },
        runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .58, minHandPresenceConfidence: .55, minTrackingConfidence: .55,
      });
      setCameraOn(true);
    } catch (e) {
      streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null;
      setError(e instanceof Error ? e.message : 'Could not start camera or hand tracking.');
    } finally { setLoading(false); }
  }, [buildSynth, instrument]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null;
    landmarkerRef.current?.close(); landmarkerRef.current = null;
    stopNote(); setCameraOn(false); setHands([initialHand, initialHand]);
  }, [stopNote]);

  useEffect(() => {
    if (!cameraOn) return;
    let raf = 0;
    const loop = () => {
      const video = videoRef.current;
      const model = landmarkerRef.current;
      if (video && model && video.readyState >= 2) {
        const result = model.detectForVideo(video, performance.now());
        const found: HandData[] = (result.landmarks ?? []).map((points, i) => {
          const wrist = points[0], thumb = points[4], index = points[8];
          const handed = result.handedness?.[i]?.[0]?.categoryName ?? `Hand ${i + 1}`;
          return { label: handed, x: (wrist.x + points[9].x) / 2, y: (wrist.y + points[9].y) / 2, pinch: Math.hypot(thumb.x-index.x, thumb.y-index.y), detected: true };
        });
        const left = found.find(h => h.label.toLowerCase() === 'left') ?? initialHand;
        const right = found.find(h => h.label.toLowerCase() === 'right') ?? initialHand;
        setHands([left, right]);
        const ctx = canvasRef.current?.getContext('2d');
        if (ctx && canvasRef.current && video) {
          const c = canvasRef.current; c.width = video.videoWidth; c.height = video.videoHeight;
          ctx.clearRect(0, 0, c.width, c.height); ctx.fillStyle = '#b7f7dc';
          for (const pts of result.landmarks ?? []) for (const p of pts) { ctx.beginPath(); ctx.arc(p.x*c.width,p.y*c.height,4,0,Math.PI*2); ctx.fill(); }
        }
        // Left-hand pinch cycles the instrument with a cooldown.
        if (left.detected && left.pinch < .055 && performance.now() - lastSwitchRef.current > 900) {
          lastSwitchRef.current = performance.now();
          setInstrument(current => { const next = INSTRUMENTS[(INSTRUMENTS.indexOf(current)+1)%INSTRUMENTS.length]; void buildSynth(next); return next; });
        }
        // Right-hand pinch plays a scale note; vertical position selects pitch.
        if (right.detected && right.pinch < .065 && synthRef.current && (!(synthRef.current instanceof Tone.Sampler) || synthRef.current.loaded)) {
          const index = Math.max(0, Math.min(NOTES.length-1, Math.round((1-right.y)*(NOTES.length-1))));
          const selected = NOTES[index];
          if (soundingRef.current !== selected) {
            if (soundingRef.current) synthRef.current.triggerRelease(soundingRef.current);
            synthRef.current.triggerAttack(selected); soundingRef.current = selected; setNote(selected);
          }
        } else if (soundingRef.current) { stopNote(); }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cameraOn, buildSynth, stopNote]);

  useEffect(() => { volumeRef.current = volume; if (synthRef.current) synthRef.current.volume.value = Tone.gainToDb(Math.max(.001, volume/100)); }, [volume]);
  useEffect(() => () => { streamRef.current?.getTracks().forEach(t => t.stop()); landmarkerRef.current?.close(); synthRef.current?.dispose(); reverbRef.current?.dispose(); }, []);

  return <main className="app-shell">
    <header className="topbar"><a className="brand" href="#top"><span className="brand-mark"><Waves size={20}/></span><span>GESTURE<span className="brand-light">/INSTRUMENT</span></span></a><div className="top-meta"><span className="live-dot"/> REAL-TIME AUDIO LAB <span className="version">MVP 0.1</span></div></header>
    <section className="hero" id="top"><div><div className="eyebrow"><span/> PLAY THE AIR</div><h1>Make music.<br/><em>Move naturally.</em></h1><p className="hero-copy">Your hands are the instrument. Choose a sound, open the camera, and turn movement into music.</p></div><div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-note note-one">♪</div><div className="hero-note note-two">♫</div><div className="hero-core"><Waves size={58}/></div></div></section>
    <section className="workspace">
      <div className="section-heading"><div><div className="eyebrow">01 / INSTRUMENT</div><h2>Choose your sound</h2></div><span className="hint">Switch anytime with a left-hand pinch</span></div>
      <div className="instrument-grid">{INSTRUMENTS.map((name,i)=><button key={name} className={`instrument-card ${instrument===name?'selected':''}`} onClick={()=>{setInstrument(name);void buildSynth(name);}}><span className="instrument-index">0{i+1}</span><span className="instrument-symbol">{['♬','♩','𝄢','∿'][i]}</span><strong>{name}</strong><small>{['Bright & percussive','Warm & expressive','Deep & resonant','Modern & flexible'][i]}</small><span className="select-indicator"/></button>)}</div>
      <div className="section-heading camera-heading"><div><div className="eyebrow">02 / MOTION CAPTURE</div><h2>Enter the performance</h2></div><span className={`status-pill ${cameraOn?'active':''}`}><span/> {cameraOn?'TRACKING ACTIVE':'CAMERA STANDBY'}</span></div>
      <div className="studio-grid"><div className="camera-panel"><div className="panel-top"><span><Camera size={15}/> LIVE CAMERA</span><span className="panel-label">UP TO 2 HANDS</span></div><div className="camera-stage">{cameraOn?<><video ref={videoRef} className="camera-video" muted playsInline/><canvas ref={canvasRef} className="landmark-canvas"/><div className="camera-corner top-left"/><div className="camera-corner top-right"/><div className="camera-corner bottom-left"/><div className="camera-corner bottom-right"/></>:<div className="camera-placeholder"><div className="camera-icon"><CameraOff size={28}/></div><strong>Your stage is waiting</strong><span>Enable your camera to begin hand tracking</span></div>}</div><div className="camera-actions"><button className="primary-button" onClick={cameraOn?stopCamera:startCamera} disabled={loading}>{cameraOn?<><Pause size={16}/> Stop camera</>:<><Play size={16}/>{loading?'Initializing…':'Enable camera'}</>}</button><span className="privacy-note">Camera frames stay in your browser; instrument samples load from the sample library.</span></div>{error&&<p className="error-text">{error}</p>}</div>
      <div className="control-panel"><div className="panel-top"><span><Activity size={15}/> PERFORMANCE</span><span className="panel-label">LIVE INPUT</span></div><div className="hand-row"><div className="hand-icon"><Hand size={21}/></div><div className="hand-info"><strong>Left hand</strong><span>{hands[0].detected?'Detected · pinch to switch instrument':'Waiting for hand'}</span></div><span className={`hand-state ${hands[0].detected?'on':''}`}/></div><div className="hand-row"><div className="hand-icon"><Hand size={21}/></div><div className="hand-info"><strong>Right hand</strong><span>{hands[1].detected?'Detected · pinch to play a note':'Waiting for hand'}</span></div><span className={`hand-state ${hands[1].detected?'on':''}`}/></div><div className="now-playing"><div className="playing-label"><span>NOW PLAYING · {soundStatus.toUpperCase()}</span><span className="playing-wave"><i/><i/><i/><i/><i/></span></div><div className="playing-note">{note}<small>{instrument.toUpperCase()}</small></div></div><div className="volume-control"><div><span><Volume2 size={15}/> Master volume</span><strong>{volume}%</strong></div><input type="range" min="0" max="100" value={volume} onChange={e=>setVolume(Number(e.target.value))}/></div><div className="tip-box"><CircleHelp size={16}/><span><strong>How to play</strong> Pinch your right thumb and index finger to sound a note. Move your hand up or down to change pitch. Pinch with your left hand to cycle instruments.</span></div></div></div>
    </section>
    <footer><span>GESTURE/INSTRUMENT <span className="footer-muted">· BUILT FOR MOVEMENT</span></span><span><Music2 size={13}/> SOUND STARTS WITH YOU</span></footer>
  </main>;
}
export default App;
