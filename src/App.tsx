import { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { WorkletSynthesizer } from 'spessasynth_lib';
import { Activity, Camera, CameraOff, CircleHelp, Hand, Music2, Pause, Play, Volume2, Waves } from 'lucide-react';

type Instrument = 'Piano' | 'Violin' | 'Cello' | 'Synth';
type HandData = { label: string; x: number; y: number; pinch: number; detected: boolean };
const INSTRUMENTS: Instrument[] = ['Piano', 'Violin', 'Cello', 'Synth'];
const NOTES = ['C4','D4','E4','G4','A4','C5','D5','E5'];
const MIDI_PROGRAM: Record<Instrument, number> = { Piano: 0, Violin: 40, Cello: 42, Synth: 81 };
const NOTE_MIDI: Record<string, number> = { C4: 60, D4: 62, E4: 64, G4: 67, A4: 69, C5: 72, D5: 74, E5: 76 };
const initialHand: HandData = { label: '—', x: .5, y: .5, pinch: 1, detected: false };

function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const synthRef = useRef<WorkletSynthesizer | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioInitRef = useRef<Promise<WorkletSynthesizer> | null>(null);
  const leftPinchingRef = useRef(false);
  const volumeRef = useRef(72);
  const soundingRef = useRef<number | null>(null);
  const lastSwitchRef = useRef(0);
  const [cameraOn, setCameraOn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [soundStatus, setSoundStatus] = useState('Tap an instrument to load its sound');
  const [error, setError] = useState('');
  const [instrument, setInstrument] = useState<Instrument>('Piano');
  const [hands, setHands] = useState<[HandData, HandData]>([initialHand, initialHand]);
  const [volume, setVolume] = useState(72);
  const [note, setNote] = useState('—');

  const ensureSynth = useCallback(async () => {
    if (synthRef.current) return synthRef.current;
    if (audioInitRef.current) return audioInitRef.current;
    audioInitRef.current = (async () => {
      setSoundStatus('Loading SoundFont engine…');
      const context = new AudioContext();
      audioContextRef.current = context;
      const workletUrl = new URL(`${import.meta.env.BASE_URL}spessasynth_processor.min.js`, window.location.href);
      await context.audioWorklet.addModule(workletUrl.toString());
      const synth = new WorkletSynthesizer(context);
      const soundfontUrl = `${import.meta.env.BASE_URL}soundfonts/FluidR3Mono_GM.sf3`;
      const response = await fetch(soundfontUrl);
      if (!response.ok) throw new Error(`SoundFont download failed (${response.status})`);
      await synth.soundBankManager.addSoundBank(await response.arrayBuffer(), 'fluidr3-gm');
      await synth.isReady;
      synth.connect(context.destination);
      synth.controllerChange(0, 7, Math.round(volumeRef.current * 1.27));
      synthRef.current = synth;
      setSoundStatus('FluidR3 SoundFont ready');
      return synth;
    })().catch((cause: unknown) => {
      audioInitRef.current = null;
      audioContextRef.current?.close();
      audioContextRef.current = null;
      setSoundStatus('SoundFont failed to load');
      throw cause;
    });
    return audioInitRef.current;
  }, []);

  const selectInstrument = useCallback(async (kind: Instrument) => {
    const synth = await ensureSynth();
    await audioContextRef.current?.resume();
    if (soundingRef.current !== null) {
      synth.noteOff(0, soundingRef.current);
      soundingRef.current = null;
      setNote('—');
    }
    synth.programChange(0, MIDI_PROGRAM[kind]);
    setInstrument(kind);
    setSoundStatus(`${kind} · FluidR3`);
  }, [ensureSynth]);

  const stopNote = useCallback(() => {
    if (soundingRef.current !== null && synthRef.current) synthRef.current.noteOff(0, soundingRef.current);
    soundingRef.current = null;
    setNote('—');
  }, []);

  const startCamera = useCallback(async () => {
    setError(''); setLoading(true);
    try {
      const synth = await ensureSynth();
      await audioContextRef.current?.resume();
      synth.programChange(0, MIDI_PROGRAM[instrument]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not initialize SoundFont audio.');
      setLoading(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 1280, height: 720 }, audio: false });
      streamRef.current = stream;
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
  }, [ensureSynth, instrument]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null;
    landmarkerRef.current?.close(); landmarkerRef.current = null;
    stopNote(); setCameraOn(false); setHands([initialHand, initialHand]);
  }, [stopNote]);

  useEffect(() => {
    if (!cameraOn || !videoRef.current || !streamRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    void videoRef.current.play().catch(cause => setError(cause instanceof Error ? cause.message : 'Camera preview could not start.'));
  }, [cameraOn]);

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
        const leftPinching = left.detected && left.pinch < .055;
        if (leftPinching && !leftPinchingRef.current && performance.now() - lastSwitchRef.current > 500) {
          lastSwitchRef.current = performance.now();
          setInstrument(current => { const next = INSTRUMENTS[(INSTRUMENTS.indexOf(current)+1)%INSTRUMENTS.length]; void selectInstrument(next).catch(cause => setError(cause instanceof Error ? cause.message : 'Instrument switch failed.')); return next; });
        }
        leftPinchingRef.current = leftPinching;
        // Right-hand pinch plays a scale note; vertical position selects pitch.
        if (right.detected && right.pinch < .065 && synthRef.current) {
          const index = Math.max(0, Math.min(NOTES.length-1, Math.round((1-right.y)*(NOTES.length-1))));
          const selected = NOTES[index];
          const midiNote = NOTE_MIDI[selected];
          if (soundingRef.current !== midiNote) {
            if (soundingRef.current !== null) synthRef.current.noteOff(0, soundingRef.current);
            synthRef.current.noteOn(0, midiNote, 105); soundingRef.current = midiNote; setNote(selected);
          }
        } else if (soundingRef.current) { stopNote(); }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cameraOn, selectInstrument, stopNote]);

  useEffect(() => { volumeRef.current = volume; synthRef.current?.controllerChange(0, 7, Math.round(volume * 1.27)); }, [volume]);
  useEffect(() => () => { streamRef.current?.getTracks().forEach(t => t.stop()); landmarkerRef.current?.close(); synthRef.current?.stopAll(true); audioContextRef.current?.close(); }, []);

  return <main className="app-shell">
    <header className="topbar"><a className="brand" href="#top"><span className="brand-mark"><Waves size={20}/></span><span>GESTURE<span className="brand-light">/INSTRUMENT</span></span></a><div className="top-meta"><span className="live-dot"/> REAL-TIME AUDIO LAB <span className="version">MVP 0.1</span></div></header>
    <section className="hero" id="top"><div><div className="eyebrow"><span/> PLAY THE AIR</div><h1>Make music.<br/><em>Move naturally.</em></h1><p className="hero-copy">Your hands are the instrument. Choose a sound, open the camera, and turn movement into music.</p></div><div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-note note-one">♪</div><div className="hero-note note-two">♫</div><div className="hero-core"><Waves size={58}/></div></div></section>
    <section className="workspace">
      <div className="section-heading"><div><div className="eyebrow">01 / INSTRUMENT</div><h2>Choose your sound</h2></div><span className="hint">Switch anytime with a left-hand pinch</span></div>
      <div className="instrument-grid">{INSTRUMENTS.map((name,i)=><button key={name} className={`instrument-card ${instrument===name?'selected':''}`} onClick={()=>{void selectInstrument(name).catch(cause => setError(cause instanceof Error ? cause.message : 'Instrument selection failed.'));}}><span className="instrument-index">0{i+1}</span><span className="instrument-symbol">{['♬','♩','𝄢','∿'][i]}</span><strong>{name}</strong><small>{['Bright & percussive','Warm & expressive','Deep & resonant','Modern & flexible'][i]}</small><span className="select-indicator"/></button>)}</div>
      <div className="section-heading camera-heading"><div><div className="eyebrow">02 / MOTION CAPTURE</div><h2>Enter the performance</h2></div><span className={`status-pill ${cameraOn?'active':''}`}><span/> {cameraOn?'TRACKING ACTIVE':'CAMERA STANDBY'}</span></div>
      <div className="studio-grid"><div className="camera-panel"><div className="panel-top"><span><Camera size={15}/> LIVE CAMERA</span><span className="panel-label">UP TO 2 HANDS</span></div><div className="camera-stage">{cameraOn?<><video ref={videoRef} className="camera-video" muted playsInline/><canvas ref={canvasRef} className="landmark-canvas"/><div className="camera-corner top-left"/><div className="camera-corner top-right"/><div className="camera-corner bottom-left"/><div className="camera-corner bottom-right"/></>:<div className="camera-placeholder"><div className="camera-icon"><CameraOff size={28}/></div><strong>Your stage is waiting</strong><span>Enable your camera to begin hand tracking</span></div>}</div><div className="camera-actions"><button className="primary-button" onClick={cameraOn?stopCamera:startCamera} disabled={loading}>{cameraOn?<><Pause size={16}/> Stop camera</>:<><Play size={16}/>{loading?'Initializing…':'Enable camera'}</>}</button><span className="privacy-note">Camera frames stay in your browser; instrument samples load from the sample library.</span></div>{error&&<p className="error-text">{error}</p>}</div>
      <div className="control-panel"><div className="panel-top"><span><Activity size={15}/> PERFORMANCE</span><span className="panel-label">LIVE INPUT</span></div><div className="hand-row"><div className="hand-icon"><Hand size={21}/></div><div className="hand-info"><strong>Left hand</strong><span>{hands[0].detected?'Detected · pinch to switch instrument':'Waiting for hand'}</span></div><span className={`hand-state ${hands[0].detected?'on':''}`}/></div><div className="hand-row"><div className="hand-icon"><Hand size={21}/></div><div className="hand-info"><strong>Right hand</strong><span>{hands[1].detected?'Detected · pinch to play a note':'Waiting for hand'}</span></div><span className={`hand-state ${hands[1].detected?'on':''}`}/></div><div className="now-playing"><div className="playing-label"><span>NOW PLAYING · {soundStatus.toUpperCase()}</span><span className="playing-wave"><i/><i/><i/><i/><i/></span></div><div className="playing-note">{note}<small>{instrument.toUpperCase()}</small></div></div><div className="volume-control"><div><span><Volume2 size={15}/> Master volume</span><strong>{volume}%</strong></div><input type="range" min="0" max="100" value={volume} onChange={e=>setVolume(Number(e.target.value))}/></div><div className="tip-box"><CircleHelp size={16}/><span><strong>How to play</strong> Tap an instrument to initialize the FluidR3 SoundFont. Pinch your right thumb and index finger to play; move your hand up or down to change pitch. Pinch once with your left hand to cycle instruments.</span></div></div></div>
    </section>
    <footer><span>GESTURE/INSTRUMENT <span className="footer-muted">· BUILT FOR MOVEMENT</span></span><span><Music2 size={13}/> SOUND STARTS WITH YOU</span></footer>
  </main>;
}
export default App;
