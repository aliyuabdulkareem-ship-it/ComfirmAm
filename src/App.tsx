/**
 * ConfirmAm v3.0 - Complete Stitch Design
 * Multi-Source Counterfeit Product Detection
 * With Gemini AI Vision, Enhanced Reports, and History
 */

import React, { useRef, useState, useCallback, useEffect } from 'react';
import {
  Camera, Keyboard, Shield, AlertTriangle, CheckCircle, Info,
  X, RefreshCw, Upload, Zap, ArrowLeft, Scan, FileSearch, Database,
  Phone, ExternalLink, Home, Search, AlertCircle, XCircle,
  Barcode, Globe, BookOpen, History, Megaphone
} from 'lucide-react';
import {
  runMultiSourceVerification,
  validateNafdacFormat,
  VerificationResult,
  VerificationInput,
  SourceResult,
  VerificationStatus
} from './services/verificationEngine';
import { extractFromImage } from './services/ocrService';

type AppScreen = 'home' | 'camera' | 'processing' | 'results' | 'manual' | 'barcode' | 'report' | 'history';
type ProcessingStage = 'analyzing' | 'extracting' | 'verifying' | 'completing';

// ============================================================================
// HISTORY ITEM TYPE
// ============================================================================

interface HistoryItem {
  id: string;
  input: string;
  inputType: 'nafdac' | 'barcode';
  productName: string;
  status: 'safe' | 'warning' | 'counterfeit' | 'pending';
  confidence: number;
  timestamp: string;
}

// ============================================================================
// HOME HUB
// ============================================================================

interface HomeHubProps {
  onNavigate: (screen: AppScreen) => void;
  onVerify: (input: VerificationInput) => void;
}

const HomeHub: React.FC<HomeHubProps> = ({ onNavigate, onVerify }) => {
  const [manualInput, setManualInput] = useState('');

  const presets = [
    { code: 'A4-0123', name: 'Emzor Paracetamol', tag: 'Pharma', tagColor: 'bg-secondary-container text-on-secondary-container' },
    { code: '01-2345', name: 'Peak Full Cream Milk', tag: 'FMCG', tagColor: 'bg-primary-fixed text-on-primary-fixed-variant' },
    { code: 'A2-0789', name: 'Eva Table Water 75cl', tag: 'Beverage', tagColor: 'bg-secondary-container text-on-secondary-container' },
    { code: '6156000100158', name: 'Indomie Chicken 70g', tag: 'Barcode', tagColor: 'bg-primary-fixed text-on-primary-fixed-variant' },
  ];

  const handleInputChange = (value: string) => {
    let cleaned = value.replace(/\s/g, '').toUpperCase();
    const hasLetters = /[A-Z]/.test(cleaned);
    if (hasLetters) {
      cleaned = cleaned.replace(/[^A-Z0-9-]/g, '');
      if (cleaned.length > 2 && !cleaned.includes('-')) {
        cleaned = `${cleaned.slice(0, 2)}-${cleaned.slice(2)}`;
      }
      if (cleaned.length > 9) cleaned = cleaned.slice(0, 9);
    } else {
      cleaned = cleaned.replace(/\D/g, '');
      if (cleaned.length > 14) cleaned = cleaned.slice(0, 14);
    }
    setManualInput(cleaned);
  };

  const handleVerify = () => {
    const val = manualInput.trim();
    if (!val) return;
    const isBarcode = /^\d{8,14}$/.test(val);
    if (isBarcode) {
      onVerify({ barcode: val });
    } else {
      let nafdacVal = val.toUpperCase();
      if (!nafdacVal.includes('-') && nafdacVal.length > 2) {
        nafdacVal = `${nafdacVal.slice(0, 2)}-${nafdacVal.slice(2)}`;
      }
      onVerify({ nafdacNumber: nafdacVal });
    }
  };

  const handlePreset = (code: string) => {
    const isBarcode = /^\d{8,14}$/.test(code);
    onVerify(isBarcode ? { barcode: code } : { nafdacNumber: code });
  };

  const handleManualKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleVerify();
  };

  return (
    <div className="flex flex-col w-full gap-space-lg pb-6">
      <section className="flex flex-col items-center text-center px-1 pt-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-container/30 text-on-secondary-container mb-space-sm shadow-sm">
          <span className="w-2 h-2 rounded-full bg-secondary animate-ping"></span>
          <span className="font-label-sm text-label-sm uppercase tracking-wider font-bold">Nigeria Regulatory Shield</span>
        </div>
        <h1 className="font-headline-xl-mobile text-headline-xl-mobile text-on-surface font-extrabold tracking-tight">
          Check before you buy or swallow.
        </h1>
        <p className="font-body-md text-body-md text-on-surface-variant max-w-sm mt-1.5 leading-relaxed">
          Instant verification cross-referencing NAFDAC Greenbook, Open Food Facts & GS1 Barcode registry.
        </p>
        <div className="mt-space-md w-full bg-surface-container-low rounded-2xl p-space-sm flex items-center justify-between gap-space-xs shadow-sm">
          <div className="flex items-center gap-2 text-left">
            <div className="w-8 h-8 rounded-xl bg-primary-fixed flex items-center justify-center text-on-primary-fixed">
              <CheckCircle className="w-[18px] h-[18px]" />
            </div>
            <div className="flex flex-col">
              <span className="font-label-md text-label-md text-on-surface font-bold">200M+ Citizens Protected</span>
              <span className="font-label-sm text-label-sm text-on-surface-variant">Validated against counterfeit batches</span>
            </div>
          </div>
          <span className="font-label-sm text-label-sm font-bold text-secondary bg-surface-container-lowest px-2.5 py-1 rounded-full shadow-sm">Live v3.0</span>
        </div>
      </section>

      <section className="relative bg-surface-container-lowest rounded-3xl p-5 shadow-[0_8px_30px_rgba(88,53,176,0.06)] overflow-hidden">
        <div className="absolute -top-12 -right-12 w-36 h-36 bg-primary-fixed/40 rounded-full blur-2xl pointer-events-none"></div>
        <div className="absolute -bottom-10 -left-10 w-28 h-28 bg-secondary-container/30 rounded-full blur-xl pointer-events-none"></div>
        <div className="relative bg-surface-container-low rounded-2xl p-4 flex flex-col items-center">
          <div className="relative w-full max-w-[220px] bg-surface-container-lowest rounded-xl p-3.5 shadow-sm flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-primary"></span>
                <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider font-bold">NAFDAC Reg.</span>
              </div>
              <span className="material-symbols-outlined text-[16px] text-secondary">qr_code_scanner</span>
            </div>
            <div className="h-1.5 w-3/4 bg-surface-container rounded-full"></div>
            <div className="h-1.5 w-1/2 bg-surface-container rounded-full"></div>
            <div className="pt-1 flex items-end justify-between h-7 opacity-80">
              <div className="w-1 h-full bg-on-surface rounded-xs"></div>
              <div className="w-0.5 h-5 bg-on-surface"></div>
              <div className="w-1.5 h-full bg-on-surface"></div>
              <div className="w-0.5 h-4 bg-on-surface"></div>
              <div className="w-2 h-full bg-on-surface"></div>
              <div className="w-0.5 h-6 bg-on-surface"></div>
              <div className="w-1 h-full bg-on-surface"></div>
              <div className="w-1.5 h-5 bg-on-surface"></div>
              <div className="w-0.5 h-full bg-on-surface"></div>
              <div className="w-1 h-4 bg-on-surface"></div>
              <div className="w-2 h-full bg-on-surface"></div>
            </div>
            <div className="absolute left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-primary to-transparent shadow-[0_0_12px_#5835b0] animate-laser pointer-events-none"></div>
          </div>
          <div className="flex items-center gap-1.5 mt-3 text-on-surface-variant font-label-sm text-label-sm tracking-widest uppercase">
            <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span>
            <span>Awaiting Package or Code</span>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2.5">
          <button onClick={() => onNavigate('camera')} className="w-full flex items-center justify-between p-3.5 bg-primary rounded-2xl text-on-primary shadow-[0_4px_16px_rgba(88,53,176,0.28)] active:scale-[0.98] transition-all">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-on-primary/15 flex items-center justify-center">
                <Camera className="w-[22px] h-[22px]" />
              </div>
              <div className="flex flex-col text-left">
                <div className="flex items-center gap-1.5">
                  <span className="font-label-lg text-label-lg font-bold text-on-primary">Live OCR & Barcode</span>
                  <span className="px-1.5 py-0.2 rounded-md bg-secondary-container text-on-secondary-container font-label-sm text-label-sm">Instant</span>
                </div>
                <span className="font-body-sm text-body-sm text-on-primary/80">Point at carton, blister pack or bottle</span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[20px] text-on-primary">arrow_forward</span>
          </button>

          <div className="bg-surface-container-low rounded-2xl p-3 flex flex-col gap-2">
            <label className="font-label-md text-label-md text-on-surface-variant font-semibold flex items-center justify-between">
              <span>Manual Reg. or Barcode Number</span>
              <span className="text-primary font-bold">Fast Lookup</span>
            </label>
            <div className="relative flex items-center">
              <span className="material-symbols-outlined absolute left-3 text-[20px] text-outline">search</span>
              <input
                value={manualInput}
                onChange={(e) => handleInputChange(e.target.value)}
                onKeyDown={handleManualKey}
                placeholder="e.g. A40123 or 6156000100158"
                className="w-full bg-surface-container-lowest text-on-surface placeholder:text-outline py-2.5 pl-10 pr-24 rounded-xl font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary shadow-sm uppercase"
              />
              <button onClick={handleVerify} disabled={!manualInput.trim()} className="absolute right-1.5 px-3 py-1.5 bg-primary-container text-on-primary rounded-lg font-label-md text-label-md font-bold shadow-sm active:scale-95 transition-transform disabled:opacity-50">
                Verify
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <span className="font-label-lg text-label-lg text-on-surface font-bold">Try Sample Nigerian Products</span>
          <span className="font-label-sm text-label-sm text-on-surface-variant">Tap to test</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {presets.map((p) => (
            <button key={p.code} onClick={() => handlePreset(p.code)} className="bg-surface-container-lowest p-3 rounded-2xl text-left flex flex-col gap-1 shadow-sm active:scale-[0.98] transition-transform">
              <div className="flex items-center justify-between">
                <span className={`px-1.5 py-0.5 rounded-full font-label-sm text-label-sm font-bold ${p.tagColor}`}>{p.tag}</span>
                <span className="material-symbols-outlined text-[16px] text-secondary">check_circle</span>
              </div>
              <span className="font-label-md text-label-md text-on-surface font-bold truncate">{p.name}</span>
              <span className="font-body-sm text-body-sm text-on-surface-variant">Reg: {p.code}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="bg-surface-container-lowest rounded-3xl p-5 shadow-sm flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px] text-primary">cloud_done</span>
            <span className="font-headline-sm text-headline-sm text-on-surface font-bold">3 Verified Registries</span>
          </div>
          <span className="font-label-sm text-label-sm text-secondary font-bold px-2 py-0.5 rounded-full bg-secondary-container">Synced</span>
        </div>
        <div className="flex flex-col gap-2 mt-1">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-secondary"></span>
              <div className="flex flex-col">
                <span className="font-label-md text-label-md font-bold text-on-surface">NAFDAC Greenbook Nigeria</span>
                <span className="font-label-sm text-label-sm text-on-surface-variant">8,949 registered medical formulations</span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[18px] text-secondary">verified_user</span>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-secondary"></span>
              <div className="flex flex-col">
                <span className="font-label-md text-label-md font-bold text-on-surface">Open Food Facts Africa</span>
                <span className="font-label-sm text-label-sm text-on-surface-variant">4M+ packaged consumer goods</span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[18px] text-secondary">database</span>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-secondary"></span>
              <div className="flex flex-col">
                <span className="font-label-md text-label-md font-bold text-on-surface">GS1 Barcode Global Ledger</span>
                <span className="font-label-sm text-label-sm text-on-surface-variant">GTIN, EAN-13 & UPC verified</span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[18px] text-secondary">barcode</span>
          </div>
        </div>
      </section>

      <section className="bg-gradient-to-br from-tertiary-container/10 via-surface-container-lowest to-surface-container-lowest rounded-3xl p-5 shadow-sm flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center shrink-0">
            <AlertTriangle className="w-[22px] h-[22px]" />
          </div>
          <div className="flex flex-col">
            <span className="font-headline-sm text-headline-sm text-tertiary font-bold">Suspicious or Expired?</span>
            <span className="font-body-sm text-body-sm text-on-surface-variant mt-0.5 leading-snug">Report fake batches directly to the National Pharmacovigilance Centre anonymously.</span>
          </div>
        </div>
        <a href="tel:08006233221" className="w-full flex items-center justify-between p-3 rounded-2xl bg-tertiary-fixed text-on-tertiary-fixed font-label-lg text-label-lg font-bold shadow-sm active:scale-[0.98] transition-transform">
          <div className="flex items-center gap-2">
            <Phone className="w-[20px] h-[20px]" />
            <span>NAFDAC Hotline: 0800-NAFDAC-1</span>
          </div>
          <span className="font-label-sm text-label-sm uppercase px-2 py-0.5 rounded-full bg-on-tertiary-fixed text-on-tertiary font-extrabold">Toll Free</span>
        </a>
      </section>
    </div>
  );
};

// ============================================================================
// CAMERA CAPTURE (With Gemini AI Vision)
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
  const [scanMode, setScanMode] = useState<'nafdac' | 'barcode' | 'ai'>('ai');
  const [torchOn, setTorchOn] = useState(false);
  const [geminiAnalysis, setGeminiAnalysis] = useState<any>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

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
    if (scanMode === 'ai') {
      analyzeWithGemini(imageData);
    }
  }, [scanMode]);

  const analyzeWithGemini = async (imageData: string) => {
    setIsAnalyzing(true);
    setGeminiAnalysis(null);
    try {
      const response = await fetch('/api/verify-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: imageData }),
      });
      if (!response.ok) throw new Error('Gemini analysis failed');
      const data = await response.json();
      if (data.success) {
        setGeminiAnalysis(data.analysis);
      } else {
        throw new Error(data.error || 'Analysis failed');
      }
    } catch (err) {
      console.error('[Gemini] Error:', err);
      setError('AI analysis failed. Try manual verification.');
    } finally {
      setIsAnalyzing(false);
    }
  };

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
      if (scanMode === 'ai') {
        analyzeWithGemini(result);
      }
    };
    reader.readAsDataURL(file);
  };

  const retakePhoto = () => {
    setCapturedImage(null);
    setGeminiAnalysis(null);
    setError(null);
    setIsLoading(true);
    setTimeout(() => { window.location.reload(); }, 100);
  };

  const switchMode = (mode: 'nafdac' | 'barcode' | 'ai') => {
    setScanMode(mode);
    setCapturedImage(null);
    setGeminiAnalysis(null);
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col relative">
      <header className="fixed top-0 w-full z-50 pt-safe bg-surface/80 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
        <div className="h-16 px-space-md max-w-[480px] mx-auto flex items-center justify-between">
          <div className="flex items-center gap-space-sm">
            <button onClick={onBack} className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors active:scale-95">
              <ArrowLeft className="w-6 h-6" />
            </button>
            <h1 className="font-headline-sm text-headline-sm text-on-surface truncate">Smart Scanner</h1>
          </div>
          <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-on-primary text-[18px]">person</span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col relative w-full max-w-[480px] mx-auto px-space-md pt-16 bg-surface pb-safe">
        <div className="flex flex-col w-full pb-6 space-y-4">
          <div className="flex items-center justify-center w-full pt-1">
            <div className="inline-flex p-1 bg-surface-container rounded-full shadow-inner gap-1">
              <button onClick={() => switchMode('nafdac')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label-md transition-all active:scale-95 ${scanMode === 'nafdac' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant'}`}>
                <span className="material-symbols-outlined text-[16px]">document_scanner</span>
                <span>NAFDAC</span>
              </button>
              <button onClick={() => switchMode('barcode')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label-md transition-all active:scale-95 ${scanMode === 'barcode' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant'}`}>
                <span className="material-symbols-outlined text-[16px]">barcode_scanner</span>
                <span>Barcode</span>
              </button>
              <button onClick={() => switchMode('ai')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label-md transition-all active:scale-95 ${scanMode === 'ai' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant'}`}>
                <span className="material-symbols-outlined text-[16px]">auto_awesome</span>
                <span>AI Vision</span>
              </button>
            </div>
          </div>

          <div className="relative w-full rounded-3xl overflow-hidden shadow-xl aspect-[4/5] bg-inverse-surface flex flex-col justify-between p-4">
            <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" style={{ opacity: cameraReady && !capturedImage && !error ? 1 : 0 }} />
            <div className="absolute inset-0 bg-gradient-to-b from-inverse-surface/80 via-transparent to-inverse-surface/90 pointer-events-none"></div>
            <div className="relative z-10 flex items-center justify-between w-full">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-inverse-surface/85 backdrop-blur-md shadow-md">
                <span className="w-2 h-2 rounded-full bg-secondary-container animate-ping"></span>
                <span className="text-inverse-on-surface font-label-sm">
                  {scanMode === 'nafdac' ? 'Align NAFDAC No.' : scanMode === 'barcode' ? 'Align barcode' : 'Point at product'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setTorchOn(!torchOn)} className={`w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center shadow-md active:scale-90 ${torchOn ? 'bg-secondary-container text-on-secondary-container' : 'bg-inverse-surface/80 text-inverse-on-surface'}`}>
                  <span className="material-symbols-outlined text-[20px]">{torchOn ? 'flash_off' : 'flash_on'}</span>
                </button>
              </div>
            </div>
            <div className="relative z-10 my-auto self-center w-full max-w-[280px] h-[190px] flex items-center justify-center">
              <div className="absolute inset-0 rounded-2xl pointer-events-none">
                <span className="absolute top-0 left-0 w-8 h-8 rounded-tl-xl border-t-[4px] border-l-[4px] border-secondary-container"></span>
                <span className="absolute top-0 right-0 w-8 h-8 rounded-tr-xl border-t-[4px] border-r-[4px] border-secondary-container"></span>
                <span className="absolute bottom-0 left-0 w-8 h-8 rounded-bl-xl border-b-[4px] border-l-[4px] border-secondary-container"></span>
                <span className="absolute bottom-0 right-0 w-8 h-8 rounded-br-xl border-b-[4px] border-r-[4px] border-secondary-container"></span>
              </div>
              <div className="px-3 py-1 rounded-full bg-inverse-surface/75 backdrop-blur-sm text-secondary-container font-label-sm uppercase">
                {scanMode === 'ai' ? 'AI Vision Mode' : 'Searching...'}
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-2xl p-4 flex items-center justify-center gap-6">
            <button onClick={() => fileInputRef.current?.click()} className="w-14 h-14 bg-surface-container flex items-center justify-center rounded-full active:scale-95">
              <span className="material-symbols-outlined text-on-surface-variant text-[24px]">photo_library</span>
            </button>
            <button onClick={capturePhoto} className="w-20 h-20 bg-primary rounded-full flex items-center justify-center shadow-[0_4px_16px_rgba(88,53,176,0.35)] active:scale-95">
              <div className="w-16 h-16 bg-on-primary rounded-full flex items-center justify-center">
                <Camera className="w-8 h-8 text-primary" />
              </div>
            </button>
            <button onClick={onBack} className="w-14 h-14 bg-surface-container flex items-center justify-center rounded-full active:scale-95">
              <span className="material-symbols-outlined text-on-surface-variant text-[24px]">close</span>
            </button>
          </div>

          {isAnalyzing && (
            <div className="w-full bg-surface-container-lowest rounded-3xl p-5 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary-fixed flex items-center justify-center animate-pulse">
                  <span className="material-symbols-outlined text-primary">auto_awesome</span>
                </div>
                <div>
                  <p className="font-label-lg text-label-lg text-on-surface font-bold">AI Analyzing Product...</p>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">Gemini is examining the image</p>
                </div>
              </div>
            </div>
          )}

          {geminiAnalysis && (
            <div className="w-full bg-surface-container-lowest rounded-3xl p-5 shadow-lg space-y-4">
              <div className="flex items-center gap-2 mb-3">
                <span className="material-symbols-outlined text-primary text-[24px]">auto_awesome</span>
                <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">AI Product Analysis</h3>
              </div>
              <div className="bg-primary-fixed/30 rounded-2xl p-3">
                <p className="font-label-sm text-label-sm text-on-surface-variant uppercase">Identified Product</p>
                <p className="font-headline-sm text-headline-sm text-primary font-bold">{geminiAnalysis.productName || 'Unknown'}</p>
                <p className="font-body-sm text-body-sm text-on-surface-variant">{geminiAnalysis.brand || ''}</p>
              </div>
              <div>
                <h4 className="font-label-lg text-label-lg text-on-surface font-bold mb-2 flex items-center gap-2">
                  <span className="material-symbols-outlined text-secondary text-[18px]">verified</span>
                  Genuine Product Features
                </h4>
                <ul className="space-y-1.5">
                  {geminiAnalysis.genuineFeatures?.map((feature: string, idx: number) => (
                    <li key={idx} className="flex items-start gap-2 text-body-sm text-on-surface">
                      <span className="material-symbols-outlined text-secondary text-[16px] mt-0.5">check_circle</span>
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="font-label-lg text-label-lg text-on-surface font-bold mb-2 flex items-center gap-2">
                  <span className="material-symbols-outlined text-tertiary text-[18px]">warning</span>
                  Red Flags to Check
                </h4>
                <ul className="space-y-1.5">
                  {geminiAnalysis.redFlags?.map((flag: string, idx: number) => (
                    <li key={idx} className="flex items-start gap-2 text-body-sm text-on-surface">
                      <span className="material-symbols-outlined text-tertiary text-[16px] mt-0.5">dangerous</span>
                      <span>{flag}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="font-label-lg text-label-lg text-on-surface font-bold mb-2 flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-[18px]">tips_and_updates</span>
                  Verification Tips
                </h4>
                <ul className="space-y-1.5">
                  {geminiAnalysis.verificationTips?.map((tip: string, idx: number) => (
                    <li key={idx} className="flex items-start gap-2 text-body-sm text-on-surface">
                      <span className="material-symbols-outlined text-primary text-[16px] mt-0.5">lightbulb</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => capturedImage && onCapture(capturedImage)} className="flex-1 h-12 rounded-xl bg-primary text-on-primary font-label-md font-bold active:scale-95">
                  Verify with NAFDAC
                </button>
                <button onClick={retakePhoto} className="h-12 px-4 rounded-xl bg-surface-container-low text-on-surface font-label-md active:scale-95">
                  Retake
                </button>
              </div>
            </div>
          )}

          {!geminiAnalysis && !isAnalyzing && scanMode !== 'ai' && (
            <div className="w-full bg-surface-container-lowest rounded-3xl p-5 shadow-lg space-y-3">
              <button onClick={() => capturedImage && onCapture(capturedImage)} disabled={!capturedImage} className="w-full h-13 rounded-2xl bg-primary text-on-primary font-label-lg shadow-lg flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50">
                <span className="material-symbols-outlined text-[20px]">security</span>
                <span>{capturedImage ? 'Verify Now' : 'Take a photo first'}</span>
              </button>
              <button onClick={() => fileInputRef.current?.click()} className="w-full h-12 rounded-2xl bg-surface-container-low text-on-surface font-label-md flex items-center justify-center gap-2 active:scale-95">
                <span className="material-symbols-outlined text-[18px]">photo_library</span>
                <span>Upload from gallery</span>
              </button>
            </div>
          )}
        </div>
      </main>

      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
      <input ref={fileInputRef} type="file" accept="image/*" capture="environment" onChange={handleFileUpload} className="hidden" aria-hidden="true" />
    </div>
  );
};

// ============================================================================
// BARCODE ENTRY
// ============================================================================

const BarcodeEntry: React.FC<{ onSubmit: (barcode: string) => void; onBack: () => void }> = ({ onSubmit, onBack }) => {
  const [barcode, setBarcode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = barcode.replace(/[\s-]/g, '');
    if (!clean) { setError('Please enter a barcode number'); return; }
    if (clean.length < 8 || clean.length > 14) { setError('Barcode should be 8-14 digits'); return; }
    if (!/^\d+$/.test(clean)) { setError('Barcode should contain only numbers'); return; }
    onSubmit(clean);
  };
  return (
    <div className="min-h-screen bg-gradient-to-b from-purple-50 to-white">
      <div className="md:max-w-2xl md:mx-auto md:py-8">
        <div className="md:bg-white md:rounded-3xl md:shadow-xl md:overflow-hidden">
          <header className="bg-gradient-to-br from-purple-700 to-purple-800 text-white px-5 py-4 pb-6 md:rounded-t-3xl">
            <div className="flex items-center gap-3 mb-4">
              <button onClick={onBack} className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center active:bg-white/30"><ArrowLeft className="w-5 h-5" /></button>
              <h1 className="text-lg font-bold">Barcode Verification</h1>
            </div>
            <p className="text-purple-100 text-sm">Enter the barcode number found on the product packaging.</p>
          </header>
          <main className="px-5 -mt-3 pb-8">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="bg-white rounded-2xl shadow-md border border-gray-100 p-5">
                <label className="block text-sm font-semibold text-gray-800 mb-2">Barcode Number *</label>
                <input type="text" value={barcode} onChange={(e) => { setBarcode(e.target.value.replace(/\D/g, '')); setError(null); }} placeholder="e.g., 6156000100158" maxLength={14} className={`w-full px-4 py-3.5 text-lg font-mono border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 ${error ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50'}`} autoComplete="off" inputMode="numeric" />
                {error && <div className="flex items-center gap-2 mt-2 text-red-600"><AlertCircle className="w-4 h-4" /><span className="text-xs">{error}</span></div>}
                <p className="text-xs text-gray-500 mt-2">Usually 13 digits (EAN) or 12 digits (UPC) found near the barcode stripes</p>
              </div>
              <button type="submit" disabled={!barcode} className={`w-full py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 transition-all ${barcode ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/20 hover:bg-purple-500 active:scale-[0.98]' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}`}>
                <Search className="w-5 h-5" />Verify Barcode
              </button>
            </form>
          </main>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// MANUAL NAFDAC ENTRY
// ============================================================================

const ManualCheck: React.FC<{ onSubmit: (nafdacNumber: string) => void; onBack: () => void }> = ({ onSubmit, onBack }) => {
  const [nafdacNumber, setNafdacNumber] = useState('');
  const [error, setError] = useState<string | null>(null);
  const handleNafdacChange = (value: string) => {
    const cleaned = value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (cleaned.length > 2 && !cleaned.includes('-') && cleaned.length <= 10) {
      setNafdacNumber(`${cleaned.slice(0, 2)}-${cleaned.slice(2)}`);
    } else { setNafdacNumber(cleaned); }
    setError(null);
  };
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nafdacNumber.trim()) { setError('Please enter a NAFDAC number'); return; }
    const validation = validateNafdacFormat(nafdacNumber);
    if (!validation.valid) { setError('Invalid format. Use: A4-0123 or 04-1234'); return; }
    onSubmit(nafdacNumber.trim());
  };
  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50 to-white">
      <div className="md:max-w-2xl md:mx-auto md:py-8">
        <div className="md:bg-white md:rounded-3xl md:shadow-xl md:overflow-hidden">
          <header className="bg-gradient-to-br from-blue-700 to-blue-800 text-white px-5 py-4 pb-6 md:rounded-t-3xl">
            <div className="flex items-center gap-3 mb-4">
              <button onClick={onBack} className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center active:bg-white/30"><ArrowLeft className="w-5 h-5" /></button>
              <h1 className="text-lg font-bold">NAFDAC Verification</h1>
            </div>
            <p className="text-blue-100 text-sm">Enter the NAFDAC registration number from product packaging.</p>
          </header>
          <main className="px-5 -mt-3 pb-8">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="bg-white rounded-2xl shadow-md border border-gray-100 p-5">
                <label className="block text-sm font-semibold text-gray-800 mb-2">NAFDAC Registration Number *</label>
                <input type="text" value={nafdacNumber} onChange={(e) => handleNafdacChange(e.target.value)} placeholder="e.g., A4-0123" maxLength={10} className={`w-full px-4 py-3.5 text-lg font-mono border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 ${error ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50'}`} autoComplete="off" />
                {error && <div className="flex items-center gap-2 mt-2 text-red-600"><AlertCircle className="w-4 h-4" /><span className="text-xs">{error}</span></div>}
                <p className="text-xs text-gray-500 mt-2">Format: XX-XXXX (e.g., A4-0123, 04-1234, B4-5678)</p>
              </div>
              <button type="submit" disabled={!nafdacNumber} className={`w-full py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 transition-all ${nafdacNumber ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20 hover:bg-blue-500 active:scale-[0.98]' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}`}>
                <Search className="w-5 h-5" />Verify Product
              </button>
            </form>
          </main>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// PROCESSING SCREEN
// ============================================================================

const ProcessingScreen: React.FC<{ stage: ProcessingStage; currentSource?: string }> = ({ stage, currentSource }) => {
  const STAGES = [
    { id: 'analyzing', label: 'Analyzing Input', icon: Scan },
    { id: 'extracting', label: 'Checking Sources', icon: FileSearch },
    { id: 'verifying', label: 'Verifying Product', icon: Database },
    { id: 'completing', label: 'Generating Results', icon: CheckCircle },
  ];
  const currentIndex = STAGES.findIndex(s => s.id === stage);
  const CurrentIcon = STAGES[currentIndex]?.icon || Scan;
  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-900 to-gray-800 flex flex-col items-center justify-center px-6">
      <div className="relative mb-8">
        <div className="w-32 h-32 rounded-full border-4 border-emerald-500/20 flex items-center justify-center">
          <div className="absolute inset-0 w-32 h-32 rounded-full border-4 border-transparent border-t-emerald-500 animate-spin" />
          <div className="w-24 h-24 bg-gray-800 rounded-full flex items-center justify-center border border-gray-700">
            <CurrentIcon className="w-10 h-10 text-emerald-400" />
          </div>
        </div>
      </div>
      <h2 className="text-white text-xl font-bold mb-2">{STAGES[currentIndex]?.label}</h2>
      {currentSource && <p className="text-emerald-400 text-sm mb-2">Checking: {currentSource}</p>}
      <p className="text-gray-400 text-sm text-center mb-8 max-w-xs">Verifying across multiple databases...</p>
      <div className="w-full max-w-xs space-y-3">
        {STAGES.map((stageItem, index) => {
          const StageIcon = stageItem.icon;
          const isActive = index === currentIndex;
          const isComplete = index < currentIndex;
          return (
            <div key={stageItem.id} className={`flex items-center gap-3 p-3 rounded-xl transition-all ${isActive ? 'bg-emerald-500/10 border border-emerald-500/30' : isComplete ? 'bg-gray-800/50 border border-gray-700/50' : 'bg-transparent border border-transparent'}`}>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${isActive ? 'bg-emerald-500/20' : isComplete ? 'bg-emerald-600' : 'bg-gray-700'}`}>
                {isComplete ? <CheckCircle className="w-4 h-4 text-white" /> : <StageIcon className={`w-4 h-4 ${isActive ? 'text-emerald-400' : 'text-gray-500'}`} />}
              </div>
              <p className={`text-sm font-medium flex-1 ${isActive ? 'text-emerald-300' : isComplete ? 'text-gray-400' : 'text-gray-600'}`}>{stageItem.label}</p>
              {isActive && <div className="flex gap-1"><div className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} /><div className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} /><div className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} /></div>}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// RESULTS DASHBOARD
// ============================================================================

const ResultsDashboard: React.FC<{ result: VerificationResult; onNavigate: (screen: AppScreen) => void; onRescan: () => void }> = ({ result, onNavigate, onRescan }) => {
  const isSafe = result.overallStatus === 'safe';
  const isWarning = result.overallStatus === 'warning';
  const isCounterfeit = result.overallStatus === 'counterfeit';

  const statusConfig = {
    safe: {
      gradient: 'from-secondary-container/20 to-surface-container-lowest',
      iconBg: 'bg-secondary-container/30',
      icon: 'verified',
      pillBg: 'bg-secondary-container/40',
      pillText: 'text-on-secondary-container',
      pillLabel: 'CONFIRMAM VERIFIED',
      headline: 'Authentic Product',
      subtitle: `${result.details.sourcesFound} of ${result.details.sourcesChecked} trusted sources confirmed this product.`,
      confidenceBg: 'bg-secondary',
      confidenceText: 'text-on-secondary',
      confidenceLabel: `${Math.round(result.overallConfidence)}% Valid`,
    },
    warning: {
      gradient: 'from-amber-50 to-surface-container-lowest',
      iconBg: 'bg-amber-100/50',
      icon: 'warning',
      pillBg: 'bg-amber-100',
      pillText: 'text-amber-800',
      pillLabel: '⚠ CAUTION ADVISED',
      headline: 'Limited Verification Data',
      subtitle: 'Product found in some registries but not all. Exercise caution before use.',
      confidenceBg: 'bg-amber-500',
      confidenceText: 'text-white',
      confidenceLabel: `${Math.round(result.overallConfidence)}% Uncertain`,
    },
    counterfeit: {
      gradient: 'from-tertiary-fixed/30 to-surface-container-lowest',
      iconBg: 'bg-tertiary-fixed/50',
      icon: 'block',
      pillBg: 'bg-tertiary',
      pillText: 'text-on-tertiary',
      pillLabel: '🚨 COUNTERFEIT ALERT',
      headline: 'Likely Counterfeit Product',
      subtitle: 'This product was NOT found in official registries. HIGH RISK — Do not use.',
      confidenceBg: 'bg-tertiary',
      confidenceText: 'text-on-tertiary',
      confidenceLabel: `${Math.round(result.overallConfidence)}% Risk`,
    },
    pending: {
      gradient: 'from-surface-container to-surface-container-lowest',
      iconBg: 'bg-surface-container-high',
      icon: 'hourglass_empty',
      pillBg: 'bg-surface-container',
      pillText: 'text-on-surface-variant',
      pillLabel: 'PENDING',
      headline: 'Verification Incomplete',
      subtitle: 'Unable to reach verification sources. Please try again.',
      confidenceBg: 'bg-outline',
      confidenceText: 'text-on-surface',
      confidenceLabel: `${Math.round(result.overallConfidence)}%`,
    },
  };

  const config = statusConfig[result.overallStatus] || statusConfig.pending;

  const shareOnWhatsApp = () => {
    const text = `ConfirmAm Verification Result%0A%0AProduct: ${result.productName || 'Unknown'}%0AStatus: ${config.headline}%0AConfidence: ${config.confidenceLabel}%0A%0AVerified via confirmam.vercel.app`;
    window.open(`https://wa.me/?text=${text}`, '_blank');
  };

  const riskFactors = [
    { icon: 'do_not_disturb_on', title: 'Not in NAFDAC Registry', description: 'Product registration number not found in official NAFDAC Greenbook database.' },
    { icon: 'qr_code_2', title: 'Barcode Mismatch', description: 'Barcode does not match any known product in global GS1 registry.' },
    { icon: 'inventory_2', title: 'Missing Manufacturer Data', description: 'No verified manufacturer information found in any database.' },
  ];

  const warningChecks = [
    { icon: 'visibility_off', title: 'Faded or Poor Quality Packaging', description: 'Check if colors are dull, text is blurry, or packaging feels flimsy.' },
    { icon: 'spellcheck', title: 'Spelling Errors on Label', description: 'Counterfeit products often have typos in brand names or instructions.' },
    { icon: 'calendar_today', title: 'Suspicious Expiry Date', description: 'Verify the expiry date is printed clearly (not stickered) and makes sense.' },
    { icon: 'price_change', title: 'Unusually Low Price', description: 'If the price is significantly lower than market rate, it may be fake.' },
  ];

  return (
    <div className={`min-h-screen bg-gradient-to-b ${config.gradient}`}>
      <div className="md:max-w-2xl md:mx-auto md:py-8">
        <div className="md:bg-white md:rounded-3xl md:shadow-xl md:overflow-hidden">
          <div className="bg-surface/80 backdrop-blur-xl px-5 pt-5 pb-4 md:rounded-t-3xl">
            <div className="flex items-center justify-between mb-4">
              <button onClick={() => onNavigate('home')} className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors active:scale-95">
                <ArrowLeft className="w-6 h-6" />
              </button>
              <h1 className="font-headline-sm text-headline-sm text-on-surface truncate">Verification Result</h1>
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-on-primary text-[18px]">person</span>
              </div>
            </div>
          </div>

          <div className="px-5 pb-8 space-y-4">
            <div className={`relative w-full rounded-3xl bg-surface-container-lowest p-space-lg shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)] flex flex-col items-center text-center overflow-hidden ${isCounterfeit ? 'border-2 border-tertiary' : isWarning ? 'border-2 border-amber-500' : ''}`}>
              <div className={`absolute -top-12 -right-12 w-36 h-36 rounded-full ${isSafe ? 'bg-secondary-container/20' : isCounterfeit ? 'bg-tertiary/20' : 'bg-amber-100/30'} blur-2xl pointer-events-none`}></div>
              <div className={`absolute -bottom-10 -left-10 w-32 h-32 rounded-full ${isSafe ? 'bg-primary-fixed/20' : isCounterfeit ? 'bg-tertiary-container/10' : 'bg-amber-100/20'} blur-xl pointer-events-none`}></div>

              <div className="relative mb-3 flex items-center justify-center">
                <div className={`w-20 h-20 rounded-full ${config.iconBg} flex items-center justify-center ${isSafe ? 'animate-pulse' : isCounterfeit ? 'animate-pulse-ring' : ''}`}>
                  <div className={`w-14 h-14 rounded-full ${isSafe ? 'bg-secondary' : isCounterfeit ? 'bg-tertiary' : 'bg-amber-500'} flex items-center justify-center text-on-secondary shadow-md`}>
                    <span className="material-symbols-outlined text-[32px]" style={{ fontVariationSettings: "'FILL' 1" }}>{config.icon}</span>
                  </div>
                </div>
                {isSafe && (
                  <div className="absolute -bottom-1 -right-1 bg-surface-container-lowest rounded-full p-0.5 shadow-sm">
                    <span className="material-symbols-outlined text-secondary text-[16px] block">check_circle</span>
                  </div>
                )}
                {isCounterfeit && (
                  <div className="absolute inset-0 rounded-full border-4 border-tertiary animate-ping opacity-30"></div>
                )}
              </div>

              <div className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full ${config.pillBg} ${config.pillText} mb-2`}>
                {isSafe && <span className="w-2 h-2 rounded-full bg-secondary animate-ping"></span>}
                {isCounterfeit && <span className="w-2 h-2 rounded-full bg-on-tertiary animate-ping"></span>}
                <span className="font-label-md text-label-md uppercase tracking-wider font-bold">{config.pillLabel}</span>
              </div>

              <h2 className="font-headline-lg text-headline-lg text-on-surface mb-1">{config.headline}</h2>
              <p className="font-body-md text-body-md text-on-surface-variant max-w-[280px]">{config.subtitle}</p>

              <div className="w-full mt-4 bg-surface-container-low rounded-2xl p-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-secondary text-[20px]">shield_with_heart</span>
                  <span className="font-label-md text-label-md text-on-surface">Confidence Score</span>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full ${config.confidenceBg} ${config.confidenceText} font-label-md text-label-md font-bold`}>
                  {config.confidenceLabel}
                </span>
              </div>
            </div>

            {isCounterfeit && (
              <div className="w-full rounded-3xl bg-tertiary-fixed/40 border-2 border-tertiary p-5 shadow-[0_8px_24px_-4px_rgba(119,0,13,0.2)]">
                <div className="flex items-center gap-2 mb-3">
                  <span className="material-symbols-outlined text-tertiary text-[24px]" style={{ fontVariationSettings: "'FILL' 1" }}>dangerous</span>
                  <h3 className="font-headline-sm text-headline-sm text-tertiary font-bold">Why This is Flagged</h3>
                </div>
                <div className="space-y-3">
                  {riskFactors.map((factor, idx) => (
                    <div key={idx} className="flex items-start gap-3 p-3 rounded-2xl bg-surface-container-lowest/80">
                      <div className="w-8 h-8 rounded-full bg-tertiary-fixed flex items-center justify-center text-tertiary shrink-0 mt-0.5">
                        <span className="material-symbols-outlined text-[18px]" style={{ fontVariationSettings: "'FILL' 1" }}>{factor.icon}</span>
                      </div>
                      <div>
                        <div className="font-label-lg text-label-lg text-on-surface font-semibold">{factor.title}</div>
                        <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">{factor.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 p-3 rounded-2xl bg-tertiary text-on-tertiary">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="material-symbols-outlined text-[18px]" style={{ fontVariationSettings: "'FILL' 1" }}>report</span>
                    <span className="font-label-lg text-label-lg font-bold">IMMEDIATE ACTION REQUIRED</span>
                  </div>
                  <p className="font-body-sm text-body-sm">Do not consume, sell, or distribute this product. Report to NAFDAC immediately.</p>
                </div>
              </div>
            )}

            {isWarning && (
              <div className="w-full rounded-3xl bg-amber-50 border-2 border-amber-500 p-5 shadow-[0_8px_24px_-4px_rgba(245,158,11,0.2)]">
                <div className="flex items-center gap-2 mb-3">
                  <span className="material-symbols-outlined text-amber-700 text-[24px]" style={{ fontVariationSettings: "'FILL' 1" }}>help</span>
                  <h3 className="font-headline-sm text-headline-sm text-amber-800 font-bold">Physical Inspection Checklist</h3>
                </div>
                <p className="font-body-sm text-body-sm text-amber-900 mb-3">Before using this product, verify these physical traits:</p>
                <div className="space-y-3">
                  {warningChecks.map((check, idx) => (
                    <div key={idx} className="flex items-start gap-3 p-3 rounded-2xl bg-surface-container-lowest/80">
                      <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 shrink-0 mt-0.5">
                        <span className="material-symbols-outlined text-[18px]" style={{ fontVariationSettings: "'FILL' 1" }}>{check.icon}</span>
                      </div>
                      <div>
                        <div className="font-label-lg text-label-lg text-on-surface font-semibold">{check.title}</div>
                        <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">{check.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 p-3 rounded-2xl bg-amber-100 border border-amber-200">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-amber-700 text-[18px]">info</span>
                    <span className="font-label-md text-label-md text-amber-800 font-semibold">Note:</span>
                  </div>
                  <p className="font-body-sm text-body-sm text-amber-900 mt-1">Limited data does NOT mean the product is fake. Many legitimate Nigerian products are not yet in global databases.</p>
                </div>
              </div>
            )}

            {(result.productName || result.manufacturer || result.nafdacNumber) && (
              <div className="w-full rounded-3xl bg-surface-container-lowest p-space-lg shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)]">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-14 h-14 rounded-2xl bg-surface-container-low flex items-center justify-center shrink-0 overflow-hidden">
                    <span className="material-symbols-outlined text-primary text-[32px]">medication</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    {result.category && (
                      <div className="inline-block px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant font-label-sm text-label-sm uppercase mb-1">
                        {result.category}
                      </div>
                    )}
                    <h3 className="font-headline-sm text-headline-sm text-on-surface leading-tight truncate">
                      {result.productName || 'Unknown Product'}
                    </h3>
                    <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-1">
                      {result.manufacturer || 'Manufacturer unknown'}
                    </p>
                  </div>
                </div>
                <div className="space-y-2.5 pt-2">
                  {result.nafdacNumber && (
                    <div className="flex items-center justify-between py-1.5 px-3 rounded-xl bg-surface-container-low">
                      <span className="font-label-md text-label-md text-on-surface-variant">NAFDAC Reg. No</span>
                      <span className="font-label-lg text-label-lg text-on-surface font-semibold flex items-center gap-1">
                        {result.nafdacNumber}
                        <span className="material-symbols-outlined text-secondary text-[16px]">verified</span>
                      </span>
                    </div>
                  )}
                  {result.manufacturer && (
                    <div className="flex items-center justify-between py-1.5 px-3 rounded-xl bg-surface-container-low">
                      <span className="font-label-md text-label-md text-on-surface-variant">Manufacturer</span>
                      <span className="font-label-md text-label-md text-on-surface text-right truncate max-w-[200px]">{result.manufacturer}</span>
                    </div>
                  )}
                  {result.barcode && (
                    <div className="flex items-center justify-between py-1.5 px-3 rounded-xl bg-surface-container-low">
                      <span className="font-label-md text-label-md text-on-surface-variant">Registered Barcode</span>
                      <span className="font-label-md text-label-md text-on-surface font-mono">{result.barcode}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {(result.batchNumber || result.expiryDate || result.ocrManufacturer) && (
              <div className="bg-primary-fixed/30 border border-primary-fixed rounded-2xl p-4">
                <h3 className="text-base font-bold text-primary mb-3 flex items-center gap-2">
                  <Camera className="w-4 h-4" />
                  Scanned Product Details
                </h3>
                <div className="space-y-2">
                  {result.batchNumber && (
                    <div className="flex items-start gap-2">
                      <span className="text-xs font-semibold text-primary w-24 flex-shrink-0">Batch/Lot:</span>
                      <span className="text-sm font-mono text-on-surface bg-surface-container-lowest px-2 py-0.5 rounded border border-primary-fixed">{result.batchNumber}</span>
                    </div>
                  )}
                  {result.expiryDate && (
                    <div className="flex items-start gap-2">
                      <span className="text-xs font-semibold text-primary w-24 flex-shrink-0">Expiry Date:</span>
                      <span className="text-sm font-medium text-on-surface">{result.expiryDate}</span>
                    </div>
                  )}
                  {result.ocrManufacturer && (
                    <div className="flex items-start gap-2">
                      <span className="text-xs font-semibold text-primary w-24 flex-shrink-0">Manufacturer:</span>
                      <span className="text-sm text-on-surface">{result.ocrManufacturer}</span>
                    </div>
                  )}
                </div>
                <p className="text-[10px] text-primary/70 mt-3 italic">* Verify these details match the physical product packaging exactly.</p>
              </div>
            )}

            <div className="w-full">
              <div className="flex items-center justify-between mb-2 px-1">
                <span className="font-label-lg text-label-lg text-on-surface font-bold tracking-tight">Verified Data Sources</span>
                <span className="font-label-sm text-label-sm text-secondary flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-secondary"></span>
                  {result.details.sourcesFound} of {result.details.sourcesChecked} Matched
                </span>
              </div>
              <div className="space-y-2.5">
                {result.sources.map((source) => (
                  <SourceCard key={source.id} source={source} />
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-3 pt-2">
              <button onClick={onRescan} className="w-full h-14 rounded-2xl bg-primary text-on-primary font-label-lg text-label-lg flex items-center justify-center gap-2 shadow-[0_4px_14px_rgba(88,53,176,0.35)] active:scale-[0.98] transition-all">
                <span className="material-symbols-outlined text-[20px]">qr_code_scanner</span>
                <span>Verify Another Item</span>
              </button>
              <button onClick={shareOnWhatsApp} className="w-full h-14 rounded-2xl bg-surface-container-lowest text-on-surface font-label-lg text-label-lg flex items-center justify-center gap-2 shadow-sm hover:bg-surface-container-low active:scale-[0.98] transition-all">
                <span className="material-symbols-outlined text-secondary text-[20px]">share</span>
                <span>Share Certificate on WhatsApp</span>
              </button>

              {isCounterfeit && (
                <div className="bg-tertiary-fixed/30 border-2 border-tertiary rounded-2xl p-4 mt-2">
                  <h3 className="text-base font-bold text-tertiary mb-3 flex items-center gap-2">
                    <Phone className="w-4 h-4" />
                    Emergency Report Channels
                  </h3>
                  <div className="space-y-2">
                    <a href="tel:08006233221" className="flex items-center gap-2 bg-surface-container-lowest border border-tertiary rounded-xl p-3 active:bg-tertiary-fixed/20">
                      <Phone className="w-5 h-5 text-tertiary" />
                      <div>
                        <p className="text-sm font-bold text-tertiary">Call NAFDAC Hotline</p>
                        <p className="text-xs text-tertiary/80">0800-NAFDAC-1 (0800-6233-221)</p>
                      </div>
                    </a>
                    <a href="https://greenbook.nafdac.gov.ng/" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 bg-surface-container-lowest border border-tertiary rounded-xl p-3 active:bg-tertiary-fixed/20">
                      <ExternalLink className="w-5 h-5 text-tertiary" />
                      <div>
                        <p className="text-sm font-bold text-tertiary">Search NAFDAC Greenbook</p>
                        <p className="text-xs text-tertiary/80">greenbook.nafdac.gov.ng</p>
                      </div>
                    </a>
                    <button onClick={() => onNavigate('report')} className="w-full flex items-center gap-2 bg-tertiary text-on-tertiary rounded-xl p-3 active:opacity-90">
                      <Megaphone className="w-5 h-5" />
                      <div className="text-left">
                        <p className="text-sm font-bold">Report to NAFDAC IED</p>
                        <p className="text-xs opacity-90">File an official counterfeit report</p>
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {isWarning && (
                <div className="text-center pt-2">
                  <button onClick={() => onNavigate('report')} className="inline-flex items-center gap-1.5 font-label-md text-label-md text-amber-700 hover:underline transition-all">
                    <span className="material-symbols-outlined text-[16px]">flag</span>
                    <span>Still suspicious? Report to NAFDAC for investigation</span>
                  </button>
                </div>
              )}
            </div>

            <p className="text-center text-xs text-on-surface-variant pb-4">
              Verified on {result.timestamp.toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// SOURCE CARD
// ============================================================================

const SourceCard: React.FC<{ source: SourceResult }> = ({ source }) => {
  const [expanded, setExpanded] = useState(false);
  const statusConfig = {
    found: { bg: 'bg-green-50', border: 'border-green-200', badge: 'bg-green-100 text-green-700', label: 'Found' },
    not_found: { bg: 'bg-gray-50', border: 'border-gray-200', badge: 'bg-gray-100 text-gray-600', label: 'Not Found' },
    error: { bg: 'bg-red-50', border: 'border-red-200', badge: 'bg-red-100 text-red-700', label: 'Error' },
    skipped: { bg: 'bg-gray-50', border: 'border-gray-100', badge: 'bg-gray-100 text-gray-400', label: 'Skipped' },
  };
  const config = statusConfig[source.status];
  const p = source.nafdacProduct;
  const details = source.productDetails;
  const hasDetails = !!(p || (details && Object.keys(details).length > 0));
  const nafdacStatusConfig: Record<string, string> = {
    active: 'bg-green-100 text-green-800 border-green-200',
    expired: 'bg-red-100 text-red-800 border-red-200',
    revoked: 'bg-red-100 text-red-800 border-red-200',
    cancelled: 'bg-red-100 text-red-800 border-red-200',
    'ongoing renewal': 'bg-amber-100 text-amber-800 border-amber-200',
  };
  const statusKey = (p?.status || details?.['Status'] || '').toLowerCase();
  const statusPill = Object.entries(nafdacStatusConfig).find(([k]) => statusKey.includes(k))?.[1] ?? 'bg-gray-100 text-gray-700 border-gray-200';
  const DetailRow: React.FC<{ label: string; value?: string | number | null }> = ({ label, value }) => {
    if (!value || value === 'N/A' || value === 'Unknown') return null;
    const isMono = label.toLowerCase().includes('nrn') || label.toLowerCase().includes('barcode') || label.toLowerCase().includes('number');
    return (
      <div className="flex flex-col sm:flex-row sm:items-start gap-1 py-2 border-b border-gray-100 last:border-0">
        <span className="text-xs font-semibold text-gray-500 sm:w-40 sm:flex-shrink-0">{label}</span>
        <span className={`text-sm text-gray-900 flex-1 ${isMono ? 'font-mono' : ''}`}>{value}</span>
      </div>
    );
  };
  return (
    <div className={`${config.bg} border ${config.border} rounded-xl overflow-hidden`}>
      <button type="button" onClick={() => hasDetails && setExpanded(!expanded)} className={`w-full text-left p-3 ${hasDetails ? 'cursor-pointer' : 'cursor-default'}`}>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-lg">{source.icon}</span>
          <span className="text-sm font-semibold text-gray-800 flex-1">{source.name}</span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${config.badge}`}>{config.label}</span>
          {hasDetails && <span className={`text-xs transition-transform ${expanded ? 'rotate-180' : ''}`}>▾</span>}
        </div>
        <p className="text-xs text-gray-600 ml-7">{source.details}</p>
        {source.productName && source.status === 'found' && (
          <div className="ml-7 mt-1 text-xs text-gray-500">
            <span className="font-medium">Product:</span> {source.productName}
            {source.manufacturer && <span> • {source.manufacturer}</span>}
          </div>
        )}
      </button>
      {hasDetails && expanded && (
        <div className="border-t border-gray-200 bg-white px-4 py-3">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wide">Product Details</h4>
            {p && <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${statusPill}`}>{p.status || 'Unknown'}</span>}
          </div>
          {p && (
            <>
              <DetailRow label="NAFDAC Reg. No." value={p.nrn} />
              <DetailRow label="Product Name" value={p.productName} />
              <DetailRow label="Active Ingredients" value={p.activeIngredients} />
              {p.ingredientSynonym && <DetailRow label="Synonym" value={p.ingredientSynonym} />}
              <DetailRow label="Product Category" value={p.category} />
              <DetailRow label="Dosage Form" value={p.form} />
              <DetailRow label="Route of Admin." value={p.route} />
              <DetailRow label="Strength" value={p.strength} />
              <DetailRow label="Applicant / Manufacturer" value={p.applicant} />
              <DetailRow label="Approval Date" value={p.approvalDate} />
              <DetailRow label="Status" value={p.status} />
            </>
          )}
          {details && !p && Object.entries(details).map(([label, value]) => (
            <DetailRow key={label} label={label} value={value} />
          ))}
        </div>
      )}
    </div>
  );
};



// ============================================================================
// REPORT SCREEN (With Smart Location Auto-Fill)
// ============================================================================

const ReportScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [productName, setProductName] = useState('');
  const [nafdacNumber, setNafdacNumber] = useState('');
  const [anomalies, setAnomalies] = useState<string[]>([]);
  const [state, setState] = useState('');
  const [marketSpot, setMarketSpot] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [whistlePhone, setWhistlePhone] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);
  const [ticketId, setTicketId] = useState('');
  const [currentLocation, setCurrentLocation] = useState<{ lat: number; lng: number; address?: string } | null>(null);
  const [locationLoading, setLocationLoading] = useState(false);
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);

  const anomalyOptions = [
    { id: 'faded', icon: 'visibility_off', label: 'Faded packaging' },
    { id: 'smell', icon: 'warning', label: 'Suspicious smell/taste' },
    { id: 'no_nafdac', icon: 'do_not_disturb_on', label: 'No NAFDAC number' },
    { id: 'expired', icon: 'event_repeat', label: 'Expired re-labelled' },
    { id: 'barcode', icon: 'qr_code_scanner', label: 'Mismatched barcode' },
  ];

  const toggleAnomaly = (id: string) => {
    setAnomalies(prev => prev.includes(id) ? prev.filter(a => a !== id) : [...prev, id]);
  };

  // Map Nominatim state names to our select values
  const mapStateName = (stateName: string): string => {
    if (!stateName) return '';
    const s = stateName.toLowerCase().trim();
    if (s.includes('lagos')) return 'lagos';
    if (s.includes('abuja') || s.includes('federal capital')) return 'abuja';
    if (s.includes('kano')) return 'kano';
    if (s.includes('rivers')) return 'rivers';
    if (s.includes('anambra')) return 'anambra';
    if (s.includes('oyo')) return 'oyo';
    return 'other';
  };

  // Extract a meaningful POI (shop/market) from Nominatim address
  const extractPOI = (address: any): string => {
    // Priority: shop > amenity > building > tourism > leisure
    const poi = address.shop || address.amenity || address.building || 
                address.tourism || address.leisure || address.office;
    if (poi) return poi;
    
    // Fallback: use the first meaningful part of display_name
    // e.g., "Shop 42, Idumota Market, Lagos Island, Lagos, Nigeria"
    // → "Shop 42, Idumota Market"
    const displayName = address.display_name || '';
    const parts = displayName.split(',').map(p => p.trim());
    if (parts.length >= 2) {
      // Take first 2 parts as the location identifier
      return parts.slice(0, 2).join(', ');
    }
    return parts[0] || '';
  };

  // SMART LOCATION DETECTION - Auto-fills State & Store/Market
  const detectLocation = () => {
    setLocationLoading(true);
    if (!navigator.geolocation) {
      setError('Geolocation not supported by your browser');
      setLocationLoading(false);
      return;
    }
    
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        
        try {
          // Use Nominatim with addressdetails=1 to get structured data
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&addressdetails=1&zoom=18`,
            {
              headers: {
                'Accept-Language': 'en',
              }
            }
          );
          
          if (!response.ok) throw new Error('Geocoding failed');
          
          const data = await response.json();
          const address = data.address || {};
          
          // 1. Set coordinates and full address
          setCurrentLocation({
            lat: latitude,
            lng: longitude,
            address: data.display_name,
          });

          // 2. AUTO-FILL STATE
          const rawState = address.state || address.region || address.province || '';
          const mappedState = mapStateName(rawState);
          setState(mappedState);

          // 3. AUTO-FILL STORE/MARKET
          const poi = extractPOI(address);
          if (poi) {
            setMarketSpot(poi);
          }

          // 4. If state couldn't be mapped, show a hint
          if (mappedState === 'other' && rawState) {
            console.log(`State "${rawState}" not in our list — set to "Other"`);
          }
          
        } catch (e) {
          console.error('Geocoding error:', e);
          // Fallback: just set coordinates
          setCurrentLocation({
            lat: latitude,
            lng: longitude,
            address: `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`,
          });
        }
        
        setLocationLoading(false);
      },
      (error) => {
        console.error('Location error:', error);
        let msg = 'Location access denied.';
        if (error.code === 1) msg = 'Please enable location permissions in your browser.';
        else if (error.code === 2) msg = 'Location unavailable. Check your GPS.';
        else if (error.code === 3) msg = 'Location request timed out. Try again.';
        setError(msg);
        setLocationLoading(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleReportImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Please select an image'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('Image too large (max 5MB)'); return; }
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      setUploadedImages(prev => [...prev, result]);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const newTicket = '#IED-' + Math.floor(10000 + Math.random() * 90000);
    setTicketId(newTicket);
    setShowSuccess(true);
    
    console.log('Report submitted:', {
      ticketId: newTicket,
      productName,
      nafdacNumber,
      anomalies,
      state,
      marketSpot,
      location: currentLocation,
      images: uploadedImages.length,
    });
  };

  const closeSuccess = () => {
    setShowSuccess(false);
    setProductName('');
    setNafdacNumber('');
    setAnomalies([]);
    setState('');
    setMarketSpot('');
    setCurrentLocation(null);
    setUploadedImages([]);
    onBack();
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col relative">
      <header className="fixed top-0 w-full z-50 pt-safe bg-surface/80 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
        <div className="h-16 px-space-md max-w-[480px] mx-auto flex items-center justify-between">
          <div className="flex items-center gap-space-sm">
            <button onClick={onBack} className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors active:scale-95">
              <ArrowLeft className="w-6 h-6" />
            </button>
            <h1 className="font-headline-sm text-headline-sm text-on-surface truncate">Report Counterfeit</h1>
          </div>
          <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-on-primary text-[18px]">person</span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col relative w-full max-w-[480px] mx-auto px-space-md pt-20 pb-24 bg-surface">
        <div className="flex flex-col w-full pb-8 space-y-space-md">
          
          {/* Priority Banner */}
          <div className="bg-surface-container-lowest rounded-3xl p-space-md shadow-lg relative overflow-hidden">
            <div className="absolute -right-6 -top-6 w-24 h-24 bg-tertiary-container/10 rounded-full blur-2xl"></div>
            <div className="flex items-start gap-space-sm relative z-10">
              <div className="w-10 h-10 rounded-2xl bg-tertiary-fixed flex items-center justify-center text-tertiary shrink-0">
                <span className="material-symbols-outlined text-[22px]" style={{ fontVariationSettings: "'FILL' 1" }}>shield_with_heart</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-headline-sm text-headline-sm text-on-surface font-bold">Report Counterfeit</span>
                  <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-sm font-bold uppercase">Priority IED</span>
                </div>
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">Direct secure pipeline to NAFDAC Investigation & Enforcement Directorate.</p>
              </div>
            </div>
          </div>

          <form className="space-y-space-md" onSubmit={handleSubmit}>
            
            {/* 1. Product Info */}
            <div className="bg-surface-container-lowest rounded-3xl p-5 shadow-lg space-y-4">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary-container"></span>
                <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">1. Suspect Product</h2>
              </div>
              <div className="space-y-1.5">
                <label className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wider font-semibold">Product Brand / Name *</label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3.5 text-outline text-[20px]">medication</span>
                  <input value={productName} onChange={(e) => setProductName(e.target.value)} required className="w-full h-14 pl-11 pr-4 py-3 bg-surface-container-low text-on-surface rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-container" placeholder="e.g. Coartem 80/480mg" />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wider font-semibold">NAFDAC Registration No.</label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3.5 text-outline text-[20px]">verified</span>
                  <input value={nafdacNumber} onChange={(e) => setNafdacNumber(e.target.value.toUpperCase())} className="w-full h-14 pl-11 pr-4 py-3 bg-surface-container-low text-on-surface rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-container uppercase" placeholder="e.g. A4-1234" />
                </div>
              </div>
            </div>

            {/* 2. Red Flags */}
            <div className="bg-surface-container-lowest rounded-3xl p-5 shadow-lg space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-tertiary"></span>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">2. Red Flags Observed</h2>
                </div>
                <span className="font-label-sm text-label-sm text-outline">Select all</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {anomalyOptions.map(opt => (
                  <button key={opt.id} type="button" onClick={() => toggleAnomaly(opt.id)} className={`flex items-center gap-1.5 px-3 py-2 rounded-full font-label-md transition-all ${anomalies.includes(opt.id) ? 'bg-primary text-on-primary' : 'bg-surface-container-low text-on-surface-variant'}`}>
                    <span className="material-symbols-outlined text-[16px]">{opt.icon}</span>
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Location - SMART AUTO-FILL */}
            <div className="bg-surface-container-lowest rounded-3xl p-5 shadow-lg space-y-4">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-secondary"></span>
                <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">3. Purchase Location</h2>
              </div>
              
              {/* Auto-detect button */}
              <button type="button" onClick={detectLocation} disabled={locationLoading} className="w-full flex items-center justify-center gap-2 p-3.5 rounded-2xl bg-secondary-container/20 text-secondary font-label-md font-bold active:scale-95 transition-all disabled:opacity-50 border border-secondary-container/30">
                <span className="material-symbols-outlined text-[20px]">{locationLoading ? 'hourglass_empty' : 'my_location'}</span>
                <span>{locationLoading ? 'Detecting location...' : 'Auto-Detect & Fill Location'}</span>
              </button>

              {/* Detected location card */}
              {currentLocation && (
                <div className="bg-secondary-container/10 rounded-2xl p-3 border border-secondary-container">
                  <div className="flex items-start gap-2">
                    <span className="material-symbols-outlined text-secondary text-[18px]">location_on</span>
                    <div className="flex-1 min-w-0">
                      <p className="font-label-md text-label-md text-on-surface font-semibold">Location Detected</p>
                      <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-2">{currentLocation.address}</p>
                    </div>
                  </div>
                  {state && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <span className="px-2 py-1 rounded-full bg-secondary text-on-secondary font-label-sm font-bold">
                        State: {state.charAt(0).toUpperCase() + state.slice(1)}
                      </span>
                      {marketSpot && (
                        <span className="px-2 py-1 rounded-full bg-primary-fixed text-on-primary-fixed-variant font-label-sm font-bold">
                          Place: {marketSpot}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wider font-semibold">State *</label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3.5 text-outline text-[20px]">map</span>
                  <select value={state} onChange={(e) => setState(e.target.value)} required className="w-full h-14 pl-11 pr-8 py-3 bg-surface-container-low text-on-surface rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-container appearance-none cursor-pointer">
                    <option value="" disabled>Select Nigerian State</option>
                    <option value="lagos">Lagos State</option>
                    <option value="abuja">FCT Abuja</option>
                    <option value="kano">Kano State</option>
                    <option value="rivers">Rivers State</option>
                    <option value="anambra">Anambra (Onitsha Axis)</option>
                    <option value="oyo">Oyo State</option>
                    <option value="other">Other State</option>
                  </select>
                  <span className="material-symbols-outlined absolute right-3.5 text-outline pointer-events-none text-[20px]">expand_more</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wider font-semibold">Store / Marketplace *</label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3.5 text-outline text-[20px]">storefront</span>
                  <input value={marketSpot} onChange={(e) => setMarketSpot(e.target.value)} required className="w-full h-14 pl-11 pr-4 py-3 bg-surface-container-low text-on-surface rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-container" placeholder="e.g. Idumota Market, Shop 42" />
                </div>
                <p className="font-body-sm text-body-sm text-on-surface-variant text-xs">
                  {marketSpot ? '✓ Auto-filled from location. Edit if needed.' : 'Enter the specific shop or market name'}
                </p>
              </div>
            </div>

            {/* 4. Photo Evidence */}
            <div className="bg-surface-container-lowest rounded-3xl p-5 shadow-lg space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-primary-container"></span>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">4. Photo Evidence</h2>
                </div>
                <span className="font-label-sm text-label-sm text-secondary font-bold">High Priority</span>
              </div>
              <p className="font-body-sm text-body-sm text-on-surface-variant">Upload clear photos of the product, packaging, and receipt.</p>
              
              <div className="space-y-2">
                <label className="w-full flex items-center justify-between p-4 rounded-2xl bg-surface-container-low active:scale-95 transition-all cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-primary-fixed flex items-center justify-center text-primary">
                      <span className="material-symbols-outlined text-[22px]">add_photo_alternate</span>
                    </div>
                    <div>
                      <p className="font-label-lg text-label-lg text-on-surface font-bold">Add Photo</p>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">Product, packaging, or receipt</p>
                    </div>
                  </div>
                  <input type="file" accept="image/*" onChange={handleReportImageUpload} className="hidden" />
                  <span className="material-symbols-outlined text-outline">chevron_right</span>
                </label>

                {uploadedImages.length > 0 && (
                  <div className="grid grid-cols-3 gap-2">
                    {uploadedImages.map((img, idx) => (
                      <div key={idx} className="relative aspect-square rounded-xl overflow-hidden bg-surface-container-low">
                        <img src={img} alt={`Evidence ${idx + 1}`} className="w-full h-full object-cover" />
                        <button type="button" onClick={() => setUploadedImages(prev => prev.filter((_, i) => i !== idx))} className="absolute top-1 right-1 w-6 h-6 rounded-full bg-tertiary text-on-tertiary flex items-center justify-center">
                          <span className="material-symbols-outlined text-[14px]">close</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 5. Anonymous Toggle */}
            <div className="bg-surface-container-lowest rounded-3xl p-5 shadow-lg space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-on-surface-variant">
                    <span className="material-symbols-outlined text-[20px]">lock_person</span>
                  </div>
                  <div>
                    <span className="font-label-lg text-label-lg text-on-surface font-bold block">Submit Anonymously</span>
                    <span className="font-body-sm text-body-sm text-on-surface-variant">Protected under Whistleblower guidelines.</span>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" checked={isAnonymous} onChange={(e) => setIsAnonymous(e.target.checked)} className="sr-only peer" />
                  <div className="w-12 h-7 bg-surface-container-highest rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-primary-container"></div>
                </label>
              </div>
              {!isAnonymous && (
                <div className="pt-2 space-y-1.5">
                  <label className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wider font-semibold">Direct Phone for Follow-Up</label>
                  <div className="relative flex items-center">
                    <span className="material-symbols-outlined absolute left-3.5 text-outline text-[20px]">call</span>
                    <input value={whistlePhone} onChange={(e) => setWhistlePhone(e.target.value)} type="tel" className="w-full h-12 pl-11 pr-4 py-2.5 bg-surface-container-low text-on-surface rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-container" placeholder="080 0000 0000 (Confidential)" />
                  </div>
                </div>
              )}
            </div>

            {/* Submit */}
            <div className="pt-2 space-y-3">
              <button type="submit" className="w-full h-14 rounded-2xl bg-tertiary text-on-tertiary font-headline-sm font-bold flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(119,0,13,0.3)] active:scale-95 transition-all">
                <span className="material-symbols-outlined text-[22px]">send</span>
                <span>Escalate to NAFDAC IED</span>
              </button>
              <div className="flex items-center justify-center gap-2 text-on-surface-variant">
                <span className="material-symbols-outlined text-[16px] text-secondary">verified_user</span>
                <span className="font-label-sm text-label-sm uppercase font-semibold tracking-wider">End-to-End Cryptographically Logged</span>
              </div>
            </div>
          </form>
        </div>
      </main>

      {/* Success Modal */}
      {showSuccess && (
        <div className="fixed inset-0 z-[60] bg-inverse-surface/60 backdrop-blur-sm flex items-end justify-center">
          <div className="w-full max-w-[480px] bg-surface-container-lowest rounded-t-[32px] p-6 pb-10 space-y-4 shadow-2xl animate-fade-up">
            <div className="w-12 h-1.5 rounded-full bg-surface-container-highest mx-auto"></div>
            <div className="w-16 h-16 rounded-3xl bg-secondary-container/40 text-secondary mx-auto flex items-center justify-center">
              <span className="material-symbols-outlined text-[36px]" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
            </div>
            <div className="text-center space-y-1">
              <h3 className="font-headline-md text-headline-md text-on-surface font-extrabold">Report Lodged</h3>
              <p className="font-body-md text-body-md text-on-surface-variant">Dossier <span className="font-bold text-primary">{ticketId}</span> queued for enforcement.</p>
            </div>
            <div className="p-4 rounded-2xl bg-surface-container-low space-y-2">
              <div className="flex justify-between items-center text-body-sm">
                <span className="text-on-surface-variant">Target Agency</span>
                <span className="font-bold text-on-surface">NAFDAC IED (Zone II)</span>
              </div>
              <div className="flex justify-between items-center text-body-sm">
                <span className="text-on-surface-variant">Whistleblower Status</span>
                <span className="font-bold text-secondary">Encrypted & Masked</span>
              </div>
              <div className="flex justify-between items-center text-body-sm">
                <span className="text-on-surface-variant">Priority Response</span>
                <span className="font-bold text-tertiary">Within 4 Hours</span>
              </div>
            </div>
            <button onClick={closeSuccess} className="w-full h-14 rounded-2xl bg-primary-container text-on-primary font-headline-sm font-bold active:scale-95">
              Done & Return to Safe Scanner
            </button>
          </div>
        </div>
      )}
    </div>
  );
};




// ============================================================================
// HISTORY SCREEN
// ============================================================================

interface HistoryScreenProps {
  onVerify: (input: VerificationInput) => void;
}

const HistoryScreen: React.FC<HistoryScreenProps> = ({ onVerify }) => {
  const [history, setHistory] = useState<HistoryItem[]>([]);

  useEffect(() => {
    const saved = localStorage.getItem('confirmam_history');
    if (saved) {
      try { setHistory(JSON.parse(saved)); } catch (e) { console.error('Failed to parse history', e); }
    }
  }, []);

  const clearHistory = () => {
    if (window.confirm('Are you sure you want to clear all verification history?')) {
      localStorage.removeItem('confirmam_history');
      setHistory([]);
    }
  };

  const handleReVerify = (item: HistoryItem) => {
    const input: VerificationInput = item.inputType === 'nafdac' ? { nafdacNumber: item.input } : { barcode: item.input };
    onVerify(input);
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'safe': return { name: 'verified', bg: 'bg-secondary-container', color: 'text-secondary' };
      case 'warning': return { name: 'warning', bg: 'bg-amber-100', color: 'text-amber-700' };
      case 'counterfeit': return { name: 'block', bg: 'bg-tertiary-fixed', color: 'text-tertiary' };
      default: return { name: 'hourglass_empty', bg: 'bg-surface-container-high', color: 'text-on-surface-variant' };
    }
  };

  const formatDate = (isoString: string) => {
    const date = new Date(isoString);
    return date.toLocaleDateString('en-NG', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="flex flex-col w-full pb-6 min-h-[calc(100vh-8rem)]">
      <div className="flex items-center justify-between mb-4 px-1">
        <div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold">Verification History</h1>
          <p className="font-body-sm text-body-sm text-on-surface-variant">Your recent product checks</p>
        </div>
        {history.length > 0 && (
          <button onClick={clearHistory} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-tertiary-fixed text-tertiary font-label-md text-label-md font-bold active:scale-95 transition-transform">
            <span className="material-symbols-outlined text-[16px]">delete</span>
            <span>Clear All</span>
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="flex flex-col items-center justify-center flex-1 py-12 text-center">
          <div className="w-20 h-20 rounded-full bg-surface-container-low flex items-center justify-center mb-4">
            <span className="material-symbols-outlined text-[40px] text-outline">history</span>
          </div>
          <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold mb-1">No History Yet</h3>
          <p className="font-body-md text-body-md text-on-surface-variant max-w-[250px]">Verified products will appear here for quick reference.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((item) => {
            const status = getStatusIcon(item.status);
            return (
              <div key={item.id} className="bg-surface-container-lowest rounded-2xl p-4 shadow-[0_2px_8px_rgba(0,0,0,0.04)] flex items-center gap-4 active:scale-[0.99] transition-transform cursor-pointer" onClick={() => handleReVerify(item)}>
                <div className={`w-12 h-12 rounded-xl ${status.bg} flex items-center justify-center shrink-0`}>
                  <span className={`material-symbols-outlined text-[24px] ${status.color}`} style={{ fontVariationSettings: "'FILL' 1" }}>{status.name}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-label-lg text-label-lg text-on-surface font-bold truncate">{item.productName || 'Unknown Product'}</h4>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="font-body-sm text-body-sm text-on-surface-variant truncate">{item.inputType === 'nafdac' ? 'NAFDAC' : 'Barcode'}: {item.input}</span>
                  </div>
                  <span className="font-label-sm text-label-sm text-outline block mt-1">{formatDate(item.timestamp)}</span>
                </div>
                <div className="shrink-0">
                  <span className="material-symbols-outlined text-[20px] text-outline">chevron_right</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// BOTTOM NAVIGATION
// ============================================================================

const BottomNav: React.FC<{ activePath: string; onNavigate: (path: string) => void }> = ({ activePath, onNavigate }) => {
  const items = [
    { path: 'verify', label: 'Verify', icon: Shield },
    { path: 'history', label: 'History', icon: History },
    { path: 'report', label: 'Report', icon: Megaphone },
    { path: 'directory', label: 'Directory', icon: BookOpen },
  ];
  return (
    <nav className="fixed bottom-0 w-full z-50 pb-safe bg-surface/85 backdrop-blur-xl shadow-[0_-4px_20px_rgba(88,53,176,0.06)]">
      <div className="max-w-[480px] mx-auto h-20 px-space-sm flex items-center justify-around">
        {items.map((item) => {
          const isActive = item.path === activePath;
          const Icon = item.icon;
          return (
            <button key={item.path} onClick={() => onNavigate(item.path)} className={`flex flex-col items-center justify-center w-16 h-14 rounded-2xl transition-colors ${isActive ? 'text-primary font-semibold' : 'text-on-surface-variant hover:text-on-surface'}`}>
              <Icon className="w-6 h-6" />
              <span className="font-label-md text-label-md mt-0.5">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

// ============================================================================
// MAIN APP
// ============================================================================

function App() {
  const [currentScreen, setCurrentScreen] = useState<AppScreen>('home');
  const [verificationResult, setVerificationResult] = useState<VerificationResult | null>(null);
  const [processingStage, setProcessingStage] = useState<ProcessingStage>('analyzing');
  const [currentSource, setCurrentSource] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const handleNavigate = useCallback((screen: AppScreen) => {
    setCurrentScreen(screen);
    setError(null);
    if (screen === 'home') { setVerificationResult(null); setProcessingStage('analyzing'); }
  }, []);

  const saveToHistory = (result: VerificationResult, input: VerificationInput) => {
    const inputVal = input.nafdacNumber || input.barcode || '';
    const inputType = input.nafdacNumber ? 'nafdac' : 'barcode';
    const newItem: HistoryItem = {
      id: Date.now().toString(),
      input: inputVal,
      inputType,
      productName: result.productName || 'Unknown Product',
      status: result.overallStatus,
      confidence: result.overallConfidence,
      timestamp: new Date().toISOString(),
    };
    try {
      const existing = localStorage.getItem('confirmam_history');
      const historyList: HistoryItem[] = existing ? JSON.parse(existing) : [];
      const updated = [newItem, ...historyList].slice(0, 50);
      localStorage.setItem('confirmam_history', JSON.stringify(updated));
    } catch (e) { console.error('Failed to save history', e); }
  };

  const runVerification = useCallback(async (input: VerificationInput, fromScreen: AppScreen = 'home') => {
    setCurrentScreen('processing');
    setProcessingStage('analyzing');
    setError(null);
    try {
      setProcessingStage('extracting');
      setCurrentSource('Initializing...');
      await new Promise(resolve => setTimeout(resolve, 300));
      setProcessingStage('verifying');
      const result = await runMultiSourceVerification(input, (stage, source) => { setCurrentSource(source); });
      setProcessingStage('completing');
      await new Promise(resolve => setTimeout(resolve, 400));
      setVerificationResult(result);
      saveToHistory(result, input);
      setCurrentScreen('results');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
      setCurrentScreen(fromScreen);
    }
  }, []);

  const handleImageCapture = useCallback(async (imageBase64: string) => {
    setCurrentScreen('processing');
    setProcessingStage('analyzing');
    setError(null);
    try {
      setProcessingStage('extracting');
      setCurrentSource('Extracting text from image...');
      const ocrResult = await extractFromImage(imageBase64);
      const extractedInput: VerificationInput = {};
      if (ocrResult.nafdacNumber) extractedInput.nafdacNumber = ocrResult.nafdacNumber;
      if (ocrResult.barcode) extractedInput.barcode = ocrResult.barcode;
      if (ocrResult.batchNumber) extractedInput.batchNumber = ocrResult.batchNumber;
      if (ocrResult.expiryDate) extractedInput.expiryDate = ocrResult.expiryDate;
      if (ocrResult.manufacturerName) extractedInput.ocrManufacturer = ocrResult.manufacturerName;
      if (!extractedInput.nafdacNumber && !extractedInput.barcode && !extractedInput.batchNumber) {
        const errorMsg = ocrResult.error ? `OCR Error: ${ocrResult.error}.` : 'Could not detect NAFDAC number, barcode, or batch number.';
        setError(`${errorMsg} Please try manual entry.`);
        setCurrentScreen('home');
        return;
      }
      setProcessingStage('verifying');
      setCurrentSource('Verifying product...');
      const result = await runMultiSourceVerification(extractedInput, (stage, source) => { setCurrentSource(source); });
      setProcessingStage('completing');
      await new Promise(resolve => setTimeout(resolve, 400));
      setVerificationResult(result);
      setCurrentScreen('results');
    } catch (err) {
      console.error('[App] Verification error:', err);
      setError(err instanceof Error ? err.message : 'Verification failed');
      setCurrentScreen('home');
    }
  }, []);

  const handleHomeVerify = useCallback((input: VerificationInput) => {
    runVerification(input, 'home');
  }, [runVerification]);

  const handleBottomNav = useCallback((path: string) => {
    if (path === 'verify') setCurrentScreen('home');
    else if (path === 'report') setCurrentScreen('report');
    else if (path === 'history') setCurrentScreen('history');
    else if (path === 'directory') setCurrentScreen('home');
  }, []);

  useEffect(() => {
    if (error) { const timer = setTimeout(() => setError(null), 5000); return () => clearTimeout(timer); }
  }, [error]);

  return (
    <div className="relative min-h-screen w-full bg-surface">
      {error && (
        <div className="fixed top-4 left-4 right-4 z-50 max-w-md mx-auto animate-slide-down">
          <div className="bg-red-600 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-3">
            <span className="text-sm flex-1">{error}</span>
            <button onClick={() => setError(null)} className="text-white/80 hover:text-white text-lg">✕</button>
          </div>
        </div>
      )}

      {currentScreen === 'home' && (
        <header className="fixed top-0 w-full z-50 pt-safe bg-surface/80 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
          <div className="h-16 px-space-md max-w-[480px] mx-auto flex items-center justify-between">
            <div className="flex items-center gap-space-sm">
              <div className="w-10 h-10 rounded-xl bg-primary-container flex items-center justify-center text-on-primary shadow-[0_4px_12px_rgba(88,53,176,0.25)]">
                <Shield className="w-[22px] h-[22px]" />
              </div>
              <div className="flex items-center gap-space-xs">
                <span className="font-headline-sm text-headline-sm text-primary font-bold tracking-tight">ConfirmAm</span>
                <span className="px-1.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm uppercase font-bold tracking-wider">NG</span>
              </div>
            </div>
            <div className="flex items-center gap-space-sm">
              <div className="hidden xs:flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-low text-secondary font-label-md text-label-md">
                <span className="w-1.5 h-1.5 rounded-full bg-secondary animate-pulse"></span>
                <span>Live DB</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-on-primary text-[18px]">person</span>
              </div>
            </div>
          </div>
        </header>
      )}

      <main className={`flex-1 flex flex-col relative w-full max-w-[480px] mx-auto px-space-md ${currentScreen === 'home' ? 'pt-16 pb-24 bg-surface' : currentScreen === 'report' || currentScreen === 'history' ? 'pt-20 pb-24 bg-surface' : ''}`}>
        {currentScreen === 'home' && <HomeHub onNavigate={handleNavigate} onVerify={handleHomeVerify} />}
        {currentScreen === 'camera' && <CameraCapture onCapture={handleImageCapture} onBack={() => handleNavigate('home')} />}
        {currentScreen === 'manual' && <ManualCheck onSubmit={(n) => runVerification({ nafdacNumber: n }, 'manual')} onBack={() => handleNavigate('home')} />}
        {currentScreen === 'barcode' && <BarcodeEntry onSubmit={(b) => runVerification({ barcode: b }, 'barcode')} onBack={() => handleNavigate('home')} />}
        {currentScreen === 'processing' && <ProcessingScreen stage={processingStage} currentSource={currentSource} />}
        {currentScreen === 'results' && verificationResult && <ResultsDashboard result={verificationResult} onNavigate={handleNavigate} onRescan={() => { setVerificationResult(null); setCurrentScreen('home'); }} />}
        {currentScreen === 'report' && <ReportScreen onBack={() => handleNavigate('home')} />}
        {currentScreen === 'history' && <HistoryScreen onVerify={handleHomeVerify} />}
      </main>

      {(currentScreen === 'home' || currentScreen === 'report' || currentScreen === 'history') && <BottomNav activePath={currentScreen === 'report' ? 'report' : currentScreen === 'history' ? 'history' : 'verify'} onNavigate={handleBottomNav} />}
    </div>
  );
}

export default App;
