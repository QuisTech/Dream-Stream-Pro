
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { CameraPosition, CameraShape, Recording, AIAnalysis } from './types';
import { analyzeTutorialContent } from './services/geminiService';

const App: React.FC = () => {
  // Streams
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  
  // Status
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [showCamera, setShowCamera] = useState(true);
  const [cameraPosition, setCameraPosition] = useState<CameraPosition>('bottom-right');
  const [cameraShape, setCameraShape] = useState<CameraShape>('circle');
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [lastAnalysis, setLastAnalysis] = useState<AIAnalysis | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Refs for recording logic
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const animationFrameRef = useRef<number>();
  const videoRef = useRef<HTMLVideoElement>(document.createElement('video'));
  const cameraVideoRef = useRef<HTMLVideoElement>(document.createElement('video'));
  const startTimeRef = useRef<number>(0);

  // Initialize hidden video elements
  useEffect(() => {
    videoRef.current.autoplay = true;
    videoRef.current.muted = true;
    cameraVideoRef.current.autoplay = true;
    cameraVideoRef.current.muted = true;
  }, []);

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    // Clear canvas
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw Screen
    if (videoRef.current.readyState >= 2) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '24px Inter';
      ctx.textAlign = 'center';
      ctx.fillText('Screen capture is not active', canvas.width / 2, canvas.height / 2);
    }

    // Draw Camera Overlay
    if (showCamera && cameraVideoRef.current.readyState >= 2) {
      const camWidth = canvas.width * 0.25;
      const camHeight = (camWidth / cameraVideoRef.current.videoWidth) * cameraVideoRef.current.videoHeight;
      const margin = 30;
      
      let x = margin;
      let y = margin;

      if (cameraPosition === 'top-right') {
        x = canvas.width - camWidth - margin;
      } else if (cameraPosition === 'bottom-left') {
        y = canvas.height - camHeight - margin;
      } else if (cameraPosition === 'bottom-right') {
        x = canvas.width - camWidth - margin;
        y = canvas.height - camHeight - margin;
      }

      ctx.save();
      if (cameraShape === 'circle') {
        ctx.beginPath();
        ctx.arc(x + camWidth / 2, y + camHeight / 2, Math.min(camWidth, camHeight) / 2, 0, Math.PI * 2);
        ctx.clip();
      } else {
        ctx.beginPath();
        ctx.roundRect(x, y, camWidth, camHeight, 12);
        ctx.clip();
      }

      ctx.drawImage(cameraVideoRef.current, x, y, camWidth, camHeight);
      ctx.restore();

      // Border for webcam
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 4;
      if (cameraShape === 'circle') {
        ctx.beginPath();
        ctx.arc(x + camWidth / 2, y + camHeight / 2, Math.min(camWidth, camHeight) / 2, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.roundRect(x, y, camWidth, camHeight, 12);
        ctx.stroke();
      }
    }

    animationFrameRef.current = requestAnimationFrame(drawFrame);
  }, [showCamera, cameraPosition, cameraShape]);

  useEffect(() => {
    drawFrame();
    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [drawFrame]);

  const startStreams = async () => {
    try {
      const sStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true
      });
      const cStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true
      });

      setScreenStream(sStream);
      setCameraStream(cStream);
      videoRef.current.srcObject = sStream;
      cameraVideoRef.current.srcObject = cStream;

      // Handle stream end
      sStream.getVideoTracks()[0].onended = () => stopRecording();
    } catch (err) {
      console.error("Error starting streams:", err);
      alert("Please grant camera and screen recording permissions.");
    }
  };

  const startRecording = async () => {
    if (!screenStream || !cameraStream) {
      await startStreams();
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const stream = canvas.captureStream(30);
    
    // Mix audio
    const audioContext = new AudioContext();
    const destination = audioContext.createMediaStreamDestination();
    
    if (cameraStream) {
      const camAudioSource = audioContext.createMediaStreamSource(cameraStream);
      camAudioSource.connect(destination);
    }
    
    if (screenStream && screenStream.getAudioTracks().length > 0) {
      const screenAudioSource = audioContext.createMediaStreamSource(screenStream);
      screenAudioSource.connect(destination);
    }

    const combinedStream = new MediaStream([
      ...stream.getVideoTracks(),
      ...destination.stream.getAudioTracks()
    ]);

    const recorder = new MediaRecorder(combinedStream, {
      mimeType: 'video/webm;codecs=vp9'
    });

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };

    recorder.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const duration = Date.now() - startTimeRef.current;
      
      const newRecording: Recording = {
        id: crypto.randomUUID(),
        blob,
        url,
        timestamp: Date.now(),
        duration,
        name: `Recording ${recordings.length + 1}`
      };

      setRecordings(prev => [newRecording, ...prev]);
      chunksRef.current = [];
      setIsAnalyzing(true);
      
      // AI Enhancement
      const analysis = await analyzeTutorialContent(`New screen recording named ${newRecording.name} duration ${Math.floor(duration/1000)}s`);
      if (analysis) setLastAnalysis(analysis);
      setIsAnalyzing(false);
    };

    startTimeRef.current = Date.now();
    recorder.start();
    mediaRecorderRef.current = recorder;
    setIsRecording(true);
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    
    // Stop tracks
    [screenStream, cameraStream].forEach(stream => {
      stream?.getTracks().forEach(track => track.stop());
    });
    setScreenStream(null);
    setCameraStream(null);
  };

  const downloadVideo = (recording: Recording) => {
    const a = document.createElement('a');
    a.href = recording.url;
    a.download = `${recording.name}.webm`;
    a.click();
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-900 text-slate-100 overflow-hidden">
      {/* Sidebar - History & AI */}
      <aside className="w-full lg:w-80 border-r border-slate-800 p-6 flex flex-col gap-6 order-2 lg:order-1 h-screen overflow-y-auto">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-blue-600 rounded-lg">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </div>
          <h1 className="text-xl font-bold tracking-tight">DemoStream Pro</h1>
        </div>

        {/* AI Insight Section */}
        {isAnalyzing && (
          <div className="bg-slate-800 rounded-xl p-4 animate-pulse">
            <div className="h-4 bg-slate-700 rounded w-3/4 mb-2"></div>
            <div className="h-3 bg-slate-700 rounded w-1/2"></div>
          </div>
        )}

        {lastAnalysis && !isAnalyzing && (
          <div className="bg-blue-600/10 border border-blue-500/20 rounded-xl p-4">
            <h3 className="text-blue-400 text-xs font-bold uppercase tracking-wider mb-2">AI Suggestion</h3>
            <h4 className="font-semibold text-sm mb-1">{lastAnalysis.title}</h4>
            <p className="text-xs text-slate-400 mb-3">{lastAnalysis.summary}</p>
            <div className="flex flex-wrap gap-1">
              {lastAnalysis.tags.map(tag => (
                <span key={tag} className="px-2 py-0.5 bg-blue-500/20 text-blue-400 text-[10px] rounded-full">#{tag}</span>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1">
          <h2 className="text-sm font-semibold text-slate-500 mb-4 uppercase tracking-widest">Recent Captures</h2>
          <div className="space-y-4">
            {recordings.length === 0 ? (
              <div className="text-center py-10 opacity-30 text-sm italic">
                No recordings yet.
              </div>
            ) : (
              recordings.map((rec) => (
                <div key={rec.id} className="group relative bg-slate-800/50 rounded-xl p-3 border border-slate-700/50 hover:border-blue-500/50 transition-all">
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-xs font-medium text-slate-300">{rec.name}</span>
                    <span className="text-[10px] text-slate-500">{Math.floor(rec.duration / 1000)}s</span>
                  </div>
                  <video src={rec.url} className="w-full rounded-md bg-black h-24 object-cover" controls />
                  <button 
                    onClick={() => downloadVideo(rec)}
                    className="mt-2 w-full text-[10px] font-semibold text-slate-400 py-1 border border-slate-700 rounded hover:bg-slate-700 hover:text-white transition-colors"
                  >
                    DOWNLOAD MP4
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>

      {/* Main Recording Area */}
      <main className="flex-1 p-6 lg:p-10 flex flex-col order-1 lg:order-2">
        <div className="flex-1 relative flex items-center justify-center bg-black rounded-3xl overflow-hidden shadow-2xl border border-slate-800">
          <canvas 
            ref={canvasRef}
            width={1920}
            height={1080}
            className="max-w-full max-h-full object-contain"
          />

          {!screenStream && !isRecording && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/80 backdrop-blur-sm">
              <div className="mb-6 p-4 bg-blue-600 rounded-full animate-bounce">
                <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                </svg>
              </div>
              <h3 className="text-2xl font-bold mb-2">Ready to Record?</h3>
              <p className="text-slate-400 mb-8 max-w-sm text-center">Give your audience a professional experience with high-definition screen capture and webcam overlays.</p>
              <button 
                onClick={startStreams}
                className="px-8 py-3 bg-blue-600 hover:bg-blue-700 rounded-full font-bold transition-all transform hover:scale-105"
              >
                Set Up Capture
              </button>
            </div>
          )}
        </div>

        {/* Controls Overlay Bar */}
        <div className="mt-8 flex flex-wrap justify-center items-center gap-4 lg:gap-8 bg-slate-800/80 backdrop-blur-md p-4 lg:p-6 rounded-2xl border border-slate-700">
          {/* Recording Controls */}
          <div className="flex items-center gap-4">
            {!isRecording ? (
              <button 
                onClick={startRecording}
                className="flex items-center gap-2 px-6 py-2 bg-red-600 hover:bg-red-700 rounded-full font-bold transition-all animate-pulse"
              >
                <div className="w-3 h-3 bg-white rounded-full"></div>
                START RECORDING
              </button>
            ) : (
              <button 
                onClick={stopRecording}
                className="flex items-center gap-2 px-6 py-2 bg-slate-100 text-slate-900 hover:bg-white rounded-full font-bold transition-all"
              >
                <div className="w-3 h-3 bg-red-600 rounded-sm"></div>
                STOP
              </button>
            )}
          </div>

          <div className="h-10 w-px bg-slate-700 hidden lg:block"></div>

          {/* Camera Config */}
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setShowCamera(!showCamera)}
              className={`p-3 rounded-xl border ${showCamera ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-700 border-slate-600 text-slate-400'}`}
              title="Toggle Webcam"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>

            <select 
              value={cameraPosition}
              onChange={(e) => setCameraPosition(e.target.value as CameraPosition)}
              className="bg-slate-700 border border-slate-600 rounded-xl px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="top-left">Top Left</option>
              <option value="top-right">Top Right</option>
              <option value="bottom-left">Bottom Left</option>
              <option value="bottom-right">Bottom Right</option>
            </select>

            <select 
              value={cameraShape}
              onChange={(e) => setCameraShape(e.target.value as CameraShape)}
              className="bg-slate-700 border border-slate-600 rounded-xl px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="circle">Circle</option>
              <option value="rect">Rectangle</option>
            </select>
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;
