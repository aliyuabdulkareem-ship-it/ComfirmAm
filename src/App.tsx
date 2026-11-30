// ============================================================================
// CAMERA CAPTURE (Stitch Design - FIXED with capture button)
// ============================================================================

const CameraCapture: React.FC<{ onCapture: (imageBase64: string) => void; onBack: () => void }> = ({ onCapture, onBack }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [scanMode, setScanMode] = useState<'nafdac' | 'barcode'>('nafdac');
  const [torchOn, setTorchOn] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const initCamera = async () => {
      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false
        });
        if (!isMounted) { mediaStream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = mediaStream;
        await new Promise(resolve => setTimeout(resolve, 50));
        if (videoRef.current && isMounted) {
          videoRef.current.srcObject = mediaStream;
          try { await videoRef.current.play(); } catch (e) { console.warn('[Camera] Play error:', e); }
          const waitForVideo = () => new Promise<void>((resolve) => {
            if (!videoRef.current) { resolve(); return; }
            if (videoRef.current.readyState >= 2) { resolve(); return; }
            const onLoaded = () => { resolve(); videoRef.current?.removeEventListener('loadeddata', onLoaded); };
            videoRef.current.addEventListener('loadeddata', onLoaded);
            setTimeout(() => { resolve(); videoRef.current?.removeEventListener('loadeddata', onLoaded); }, 2000);
          });
          await waitForVideo();
          if (isMounted) { setCameraReady(true); setIsLoading(false); }
        }
      } catch (err) {
        if (!isMounted) return;
        console.error('[Camera] Error:', err);
        let errorMessage = 'Could not access camera.';
        if (err instanceof DOMException) {
          if (err.name === 'NotAllowedError') errorMessage = 'Camera permission denied.';
          else if (err.name === 'NotFoundError') errorMessage = 'No camera found. Upload a photo instead.';
          else if (err.name === 'NotReadableError') errorMessage = 'Camera is being used by another app.';
        }
        setError(errorMessage);
        setIsLoading(false);
      }
    };
    initCamera();
    return () => {
      isMounted = false;
      if (streamRef.current) { streamRef.current.getTracks().forEach(track => track.stop()); streamRef.current = null; }
    };
  }, []);

  const capturePhoto = useCallback(() => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 1920;
    canvas.height = video.videoHeight || 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const imageData = canvas.toDataURL('image/jpeg', 0.92);
    if (streamRef.current) { streamRef.current.getTracks().forEach(track => track.stop()); streamRef.current = null; }
    setCapturedImage(imageData);
    setCameraReady(false);
  }, []);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Please select an image file'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('Image too large (max 5MB)'); return; }
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      if (streamRef.current) { streamRef.current.getTracks().forEach(track => track.stop()); streamRef.current = null; }
      setCapturedImage(result);
      setCameraReady(false);
    };
    reader.readAsDataURL(file);
  };

  const retakePhoto = () => { setCapturedImage(null); setError(null); setIsLoading(true); setTimeout(() => { window.location.reload(); }, 100); };

  const toggleTorch = () => setTorchOn(!torchOn);

  const switchMode = (mode: 'nafdac' | 'barcode') => {
    setScanMode(mode);
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col relative">
      {/* Header */}
      <header className="fixed top-0 w-full z-50 pt-safe bg-surface/80 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
        <div className="h-16 px-space-md max-w-[480px] mx-auto flex items-center justify-between">
          <div className="flex items-center gap-space-sm">
            <button onClick={onBack} className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors active:scale-95">
              <ArrowLeft className="w-6 h-6" />
            </button>
            <h1 className="font-headline-sm text-headline-sm text-on-surface truncate">Active Scanner</h1>
          </div>
          <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-on-primary text-[18px]">person</span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col relative w-full max-w-[480px] mx-auto px-space-md pt-16 bg-surface pb-safe">
        <div className="flex flex-col w-full pb-6 space-y-4">
          {/* Mode Switcher */}
          <div className="flex items-center justify-center w-full pt-1">
            <div className="inline-flex p-1 bg-surface-container rounded-full shadow-inner gap-1">
              <button
                onClick={() => switchMode('nafdac')}
                className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full font-label-md transition-all active:scale-95 ${
                  scanMode === 'nafdac' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]" style={{ fontVariationSettings: scanMode === 'nafdac' ? "'FILL' 1" : "'FILL' 0" }}>document_scanner</span>
                <span>NAFDAC OCR</span>
              </button>
              <button
                onClick={() => switchMode('barcode')}
                className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full font-label-md transition-all active:scale-95 ${
                  scanMode === 'barcode' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">barcode_scanner</span>
                <span>Barcode Scan</span>
              </button>
            </div>
          </div>

          {/* Viewfinder */}
          <div className="relative w-full rounded-3xl overflow-hidden shadow-xl aspect-[4/5] bg-inverse-surface flex flex-col justify-between p-4">
            {/* Camera Feed */}
            <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" style={{ opacity: cameraReady && !capturedImage && !error ? 1 : 0 }} />
            
            {/* Gradient Overlays */}
            <div className="absolute inset-0 bg-gradient-to-b from-inverse-surface/80 via-transparent to-inverse-surface/90 pointer-events-none"></div>

            {/* Top Controls */}
            <div className="relative z-10 flex items-center justify-between w-full">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-inverse-surface/85 backdrop-blur-md shadow-md">
                <span className="w-2 h-2 rounded-full bg-secondary-container animate-ping"></span>
                <span className="text-inverse-on-surface font-label-sm">
                  {scanMode === 'nafdac' ? 'Align NAFDAC No. inside frame' : 'Align barcode within guidelines'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={toggleTorch} className={`w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center shadow-md active:scale-90 transition-transform ${torchOn ? 'bg-secondary-container text-on-secondary-container' : 'bg-inverse-surface/80 text-inverse-on-surface'}`}>
                  <span className="material-symbols-outlined text-[20px]">{torchOn ? 'flash_off' : 'flash_on'}</span>
                </button>
                <button className="w-10 h-10 rounded-full bg-inverse-surface/80 backdrop-blur-md text-inverse-on-surface flex items-center justify-center shadow-md active:scale-90 transition-transform">
                  <span className="material-symbols-outlined text-[20px]">flip_camera_ios</span>
                </button>
              </div>
            </div>

            {/* Reticle */}
            <div className="relative z-10 my-auto self-center w-full max-w-[280px] h-[190px] flex items-center justify-center">
              <div className="absolute inset-0 rounded-2xl pointer-events-none">
                <span className="absolute top-0 left-0 w-8 h-8 rounded-tl-xl border-t-[4px] border-l-[4px] border-secondary-container shadow-[0_0_12px_rgba(108,248,187,0.7)]"></span>
                <span className="absolute top-0 right-0 w-8 h-8 rounded-tr-xl border-t-[4px] border-r-[4px] border-secondary-container shadow-[0_0_12px_rgba(108,248,187,0.7)]"></span>
                <span className="absolute bottom-0 left-0 w-8 h-8 rounded-bl-xl border-b-[4px] border-l-[4px] border-secondary-container shadow-[0_0_12px_rgba(108,248,187,0.7)]"></span>
                <span className="absolute bottom-0 right-0 w-8 h-8 rounded-br-xl border-b-[4px] border-r-[4px] border-secondary-container shadow-[0_0_12px_rgba(108,248,187,0.7)]"></span>
              </div>
              <div className="absolute inset-x-2 h-1 bg-gradient-to-r from-transparent via-secondary-container to-transparent shadow-[0_0_14px_rgba(108,248,187,0.9)] animate-laser pointer-events-none opacity-90"></div>
              <div className="px-3 py-1 rounded-full bg-inverse-surface/75 backdrop-blur-sm text-secondary-container font-label-sm tracking-wider uppercase shadow-sm">
                {scanMode === 'nafdac' ? 'Searching Active Code...' : 'Tracking Barcode...'}
              </div>
            </div>

            {/* Bottom Status */}
            <div className="relative z-10 w-full flex items-center justify-between pt-2">
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-container/20 backdrop-blur-md">
                <span className="material-symbols-outlined text-secondary-container text-[16px]" style={{ fontVariationSettings: "'FILL' 1" }}>verified</span>
                <span className="font-label-sm text-secondary-container tracking-wider uppercase">NAFDAC Greenbook Sync</span>
              </div>
              <div className="flex items-center gap-1 text-inverse-on-surface/80 font-label-sm">
                <span className="material-symbols-outlined text-[14px]">auto_fix_high</span>
                <span>Auto-Focus On</span>
              </div>
            </div>
          </div>

          {/* Bottom Controls - CAPTURE BUTTON RESTORED */}
          <div className="bg-surface-container-low rounded-2xl p-4 flex items-center justify-center gap-6">
            <button onClick={() => fileInputRef.current?.click()} className="w-14 h-14 bg-surface-container flex items-center justify-center rounded-full transition-colors active:scale-95" aria-label="Upload photo">
              <span className="material-symbols-outlined text-on-surface-variant text-[24px]">photo_library</span>
            </button>

            <button onClick={capturePhoto} className="w-20 h-20 bg-primary rounded-full flex items-center justify-center shadow-[0_4px_16px_rgba(88,53,176,0.35)] transition-all active:scale-95" aria-label="Take photo">
              <div className="w-16 h-16 bg-on-primary rounded-full flex items-center justify-center">
                <Camera className="w-8 h-8 text-primary" />
              </div>
            </button>

            <button onClick={onBack} className="w-14 h-14 bg-surface-container flex items-center justify-center rounded-full transition-colors active:scale-95" aria-label="Cancel">
              <span className="material-symbols-outlined text-on-surface-variant text-[24px]">close</span>
            </button>
          </div>

          {/* Detection Result Card */}
          <div className="w-full bg-surface-container-lowest rounded-3xl p-5 shadow-[0px_8px_24px_-4px_rgba(88,53,176,0.06),0px_2px_6px_-1px_rgba(15,23,42,0.03)] space-y-4">
            <div className="flex items-center justify-between p-3 rounded-2xl bg-surface-container-low">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-primary-fixed flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-primary text-[20px]">magic_button</span>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-label-sm text-on-surface-variant uppercase tracking-wider">Detected String</span>
                  <span className="font-headline-sm text-headline-sm text-primary truncate tracking-tight">
                    {scanMode === 'nafdac' ? 'NAFDAC REG: A4-0123' : 'EAN: 6151100021482'}
                  </span>
                </div>
              </div>
              <div className="flex flex-col items-end shrink-0 pl-2">
                <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label-sm">98% Match</span>
                <span className="font-label-sm text-secondary text-[10px] mt-0.5">High Confidence</span>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <button onClick={() => capturedImage && onCapture(capturedImage)} disabled={!capturedImage} className="w-full h-13 py-3.5 px-6 rounded-2xl bg-primary text-on-primary font-label-lg shadow-[0px_4px_14px_rgba(88,53,176,0.35)] flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed">
                <span className="material-symbols-outlined text-[20px]" style={{ fontVariationSettings: "'FILL' 1" }}>security</span>
                <span>{capturedImage ? 'Verify Instantly' : 'Take a photo first'}</span>
              </button>
              <button onClick={() => fileInputRef.current?.click()} className="w-full h-12 py-3 px-4 rounded-2xl bg-surface-container-lowest hover:bg-surface-container-low text-on-surface font-label-md shadow-sm flex items-center justify-between active:scale-[0.98] transition-all">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary-fixed flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-primary text-[18px]">photo_library</span>
                  </div>
                  <div className="flex flex-col text-left">
                    <span className="font-label-md text-on-surface">Upload photo from gallery</span>
                    <span className="font-body-sm text-on-surface-variant text-[11px]">Select a screenshot or label photo</span>
                  </div>
                </div>
                <span className="material-symbols-outlined text-outline text-[20px]">chevron_right</span>
              </button>
            </div>

            <div className="pt-1 flex items-center justify-center">
              <button onClick={() => onBack()} className="inline-flex items-center gap-1.5 py-1 px-3 rounded-full text-on-surface-variant hover:text-primary font-label-md transition-colors">
                <span className="material-symbols-outlined text-[16px]">keyboard</span>
                <span>Can't scan? Type code manually</span>
              </button>
            </div>
          </div>

          {/* Trust Prompt */}
          <div className="w-full bg-surface-container-low rounded-2xl p-3.5 flex items-center gap-3 shadow-sm">
            <div className="w-8 h-8 rounded-xl bg-secondary-container/60 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-on-secondary-container text-[18px]">shield</span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-label-md text-on-surface">Always check physical seal & expiry</span>
              <span className="font-body-sm text-on-surface-variant">Cross-checked in real-time with official NAFDAC registry.</span>
            </div>
          </div>
        </div>
      </main>

      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
      <input ref={fileInputRef} type="file" accept="image/*" capture="environment" onChange={handleFileUpload} className="hidden" aria-hidden="true" />
    </div>
  );
};
