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
import { supabase, getProfile, updateProfile, saveVerification, getHistory } from './lib/supabase';

type AppScreen = 'home' | 'camera' | 'processing' | 'results' | 'manual' | 'barcode' | 'report' | 'history' | 'signin' | 'signup' | 'profile';
type ProcessingStage = 'analyzing' | 'extracting' | 'verifying' | 'completing';
type UserRole = 'consumer' | 'merchant';
type LegalType = 'privacy' | 'terms' | 'refund' | 'cookie' | 'about';

interface HistoryItem {
  id: string; input: string; inputType: 'nafdac' | 'barcode';
  productName: string; status: 'safe' | 'warning' | 'counterfeit' | 'pending';
  confidence: number; timestamp: string;
}

interface UserProfile {
  id?: string; fullName: string; phone: string; email: string; state: string;
  role: UserRole; avatar?: string; scansVerified: number; fakesCaught: number;
  recallAlertsEnabled: boolean; biometricEnabled: boolean;
}

// ============================================================================
// LEGAL & COMPLIANCE COMPONENTS
// ============================================================================

const LegalContent: Record<string, { title: string; body: string }> = {
  privacy: { title: 'Privacy Policy', body: 'ConfirmAm collects minimal data for verification. We store history securely via Supabase. Location data is used solely to localize alerts. You can request data deletion anytime via Profile.' },
  terms: { title: 'Terms of Service', body: 'Verification results are advisory only. ConfirmAm is not liable for health outcomes. Users must not submit false reports. NAFDAC numbers are sourced from the public Greenbook.' },
  refund: { title: 'Refund Policy', body: 'ConfirmAm is a free service. No payments are collected, therefore no refunds are applicable.' },
  cookie: { title: 'Cookie Policy', body: 'We use essential cookies to maintain login sessions and store verification history locally. No tracking or advertising cookies are used.' },
  about: { title: 'About ConfirmAm', body: 'A Nigerian regulatory shield helping citizens verify product authenticity against NAFDAC, Open Food Facts, and GS1 Barcode registry. Built for Nigerian consumers.' },
};

const LegalModal: React.FC<{ type: LegalType; onClose: () => void }> = ({ type, onClose }) => {
  const c = LegalContent[type] || LegalContent.about;
  return (
    <div className="fixed inset-0 z-[100] bg-inverse-surface/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-container-lowest rounded-3xl p-6 max-w-md w-full shadow-2xl animate-fade-up">
        <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold mb-4">{c.title}</h2>
        <p className="font-body-md text-body-md text-on-surface-variant leading-relaxed mb-6">{c.body}</p>
        <button onClick={onClose} className="w-full h-12 rounded-2xl bg-primary text-on-primary font-label-lg font-bold active:scale-95">Close</button>
      </div>
    </div>
  );
};

const CookieBanner: React.FC = () => {
  const [show, setShow] = useState(false);
  useEffect(() => { if (!localStorage.getItem('confirmam_cookie_consent')) setShow(true); }, []);
  const accept = () => { localStorage.setItem('confirmam_cookie_consent', 'accepted'); setShow(false); };
  if (!show) return null;
  return (
    <div className="fixed bottom-24 left-4 right-4 z-[90] bg-inverse-surface text-inverse-on-surface p-4 rounded-2xl shadow-xl flex flex-col gap-3 animate-slide-up">
      <p className="font-body-sm text-body-sm">We use essential cookies to keep you logged in and save your verification history. No tracking cookies.</p>
      <div className="flex gap-2">
        <button onClick={accept} className="flex-1 h-10 rounded-xl bg-primary text-on-primary font-label-md font-bold active:scale-95">Accept</button>
        <button onClick={accept} className="flex-1 h-10 rounded-xl bg-surface-container text-on-surface font-label-md font-bold active:scale-95">Decline</button>
      </div>
    </div>
  );
};

const FooterLinks: React.FC<{ onOpenModal: (type: LegalType) => void }> = ({ onOpenModal }) => (
  <div className="mt-8 pt-4 border-t border-surface-container-high flex flex-wrap justify-center gap-4 text-outline select-none pb-8">
    <button onClick={() => onOpenModal('privacy')} className="font-label-sm text-label-sm hover:text-primary">Privacy</button>
    <button onClick={() => onOpenModal('terms')} className="font-label-sm text-label-sm hover:text-primary">Terms</button>
    <button onClick={() => onOpenModal('refund')} className="font-label-sm text-label-sm hover:text-primary">Refunds</button>
    <button onClick={() => onOpenModal('cookie')} className="font-label-sm text-label-sm hover:text-primary">Cookies</button>
    <button onClick={() => onOpenModal('about')} className="font-label-sm text-label-sm hover:text-primary">About</button>
  </div>
);

// ============================================================================
// HOME HUB
// ============================================================================

interface HomeHubProps {
  onNavigate: (screen: AppScreen) => void;
  onVerify: (input: VerificationInput) => void;
  onOpenLegal: (type: LegalType) => void;
}

const HomeHub: React.FC<HomeHubProps> = ({ onNavigate, onVerify, onOpenLegal }) => {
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
      if (cleaned.length > 2 && !cleaned.includes('-')) cleaned = `${cleaned.slice(0, 2)}-${cleaned.slice(2)}`;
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
    if (isBarcode) onVerify({ barcode: val });
    else {
      let nafdacVal = val.toUpperCase();
      if (!nafdacVal.includes('-') && nafdacVal.length > 2) nafdacVal = `${nafdacVal.slice(0, 2)}-${nafdacVal.slice(2)}`;
      onVerify({ nafdacNumber: nafdacVal });
    }
  };

  const handlePreset = (code: string) => {
    const isBarcode = /^\d{8,14}$/.test(code);
    onVerify(isBarcode ? { barcode: code } : { nafdacNumber: code });
  };

  return (
    <div className="flex flex-col w-full gap-space-lg pb-6">
      <section className="flex flex-col items-center text-center px-1 pt-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-container/30 text-on-secondary-container mb-space-sm shadow-sm">
          <span className="w-2 h-2 rounded-full bg-secondary animate-ping"></span>
          <span className="font-label-sm text-label-sm uppercase tracking-wider font-bold">Nigeria Regulatory Shield</span>
        </div>
        <h1 className="font-headline-xl-mobile text-headline-xl-mobile text-on-surface font-extrabold tracking-tight">Check before you buy or swallow.</h1>
        <p className="font-body-md text-body-md text-on-surface-variant max-w-sm mt-1.5 leading-relaxed">Instant verification cross-referencing NAFDAC Greenbook, Open Food Facts & GS1 Barcode registry.</p>
        <div className="mt-space-md w-full bg-surface-container-low rounded-2xl p-space-sm flex items-center justify-between gap-space-xs shadow-sm">
          <div className="flex items-center gap-2 text-left">
            <div className="w-8 h-8 rounded-xl bg-primary-fixed flex items-center justify-center text-on-primary-fixed"><CheckCircle className="w-[18px] h-[18px]" /></div>
            <div className="flex flex-col">
              <span className="font-label-md text-label-md text-on-surface font-bold">200M+ Citizens Protected</span>
              <span className="font-label-sm text-label-sm text-on-surface-variant">Validated against counterfeit batches</span>
            </div>
          </div>
          <span className="font-label-sm text-label-sm font-bold text-secondary bg-surface-container-lowest px-2.5 py-1 rounded-full shadow-sm">Live v3.3</span>
        </div>
      </section>

      <section className="relative bg-surface-container-lowest rounded-3xl p-5 shadow-[0_8px_30px_rgba(88,53,176,0.06)] overflow-hidden">
        <div className="absolute -top-12 -right-12 w-36 h-36 bg-primary-fixed/40 rounded-full blur-2xl pointer-events-none"></div>
        <div className="absolute -bottom-10 -left-10 w-28 h-28 bg-secondary-container/30 rounded-full blur-xl pointer-events-none"></div>
        <div className="relative bg-surface-container-low rounded-2xl p-4 flex flex-col items-center">
          <div className="relative w-full max-w-[220px] bg-surface-container-lowest rounded-xl p-3.5 shadow-sm flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-primary"></span><span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider font-bold">NAFDAC Reg.</span></div>
              <span className="material-symbols-outlined text-[16px] text-secondary">qr_code_scanner</span>
            </div>
            <div className="h-1.5 w-3/4 bg-surface-container rounded-full"></div>
            <div className="h-1.5 w-1/2 bg-surface-container rounded-full"></div>
            <div className="pt-1 flex items-end justify-between h-7 opacity-80">
              <div className="w-1 h-full bg-on-surface rounded-xs"></div><div className="w-0.5 h-5 bg-on-surface"></div><div className="w-1.5 h-full bg-on-surface"></div>
              <div className="w-0.5 h-4 bg-on-surface"></div><div className="w-2 h-full bg-on-surface"></div><div className="w-0.5 h-6 bg-on-surface"></div>
              <div className="w-1 h-full bg-on-surface"></div><div className="w-1.5 h-5 bg-on-surface"></div><div className="w-0.5 h-full bg-on-surface"></div>
              <div className="w-1 h-4 bg-on-surface"></div><div className="w-2 h-full bg-on-surface"></div>
            </div>
            <div className="absolute left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-primary to-transparent shadow-[0_0_12px_#5835b0] animate-laser pointer-events-none"></div>
          </div>
          <div className="flex items-center gap-1.5 mt-3 text-on-surface-variant font-label-sm text-label-sm tracking-widest uppercase">
            <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span><span>Awaiting Package or Code</span>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2.5">
          <button onClick={() => onNavigate('camera')} className="w-full flex items-center justify-between p-3.5 bg-primary rounded-2xl text-on-primary shadow-[0_4px_16px_rgba(88,53,176,0.28)] active:scale-[0.98] transition-all">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-on-primary/15 flex items-center justify-center"><Camera className="w-[22px] h-[22px]" /></div>
              <div className="flex flex-col text-left">
                <div className="flex items-center gap-1.5"><span className="font-label-lg text-label-lg font-bold text-on-primary">Live OCR & Barcode</span><span className="px-1.5 py-0.2 rounded-md bg-secondary-container text-on-secondary-container font-label-sm text-label-sm">Instant</span></div>
                <span className="font-body-sm text-body-sm text-on-primary/80">Point at carton, blister pack or bottle</span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[20px] text-on-primary">arrow_forward</span>
          </button>

          <div className="bg-surface-container-low rounded-2xl p-3 flex flex-col gap-2">
            <label className="font-label-md text-label-md text-on-surface-variant font-semibold flex items-center justify-between"><span>Manual Reg. or Barcode Number</span><span className="text-primary font-bold">Fast Lookup</span></label>
            <div className="relative flex items-center">
              <span className="material-symbols-outlined absolute left-3 text-[20px] text-outline">search</span>
              <input value={manualInput} onChange={(e) => handleInputChange(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleVerify()} placeholder="e.g. A40123 or 6156000100158" className="w-full bg-surface-container-lowest text-on-surface placeholder:text-outline py-2.5 pl-10 pr-24 rounded-xl font-body-md text-body-md focus:outline-none focus:ring-2 focus:ring-primary shadow-sm uppercase" />
              <button onClick={handleVerify} disabled={!manualInput.trim()} className="absolute right-1.5 px-3 py-1.5 bg-primary-container text-on-primary rounded-lg font-label-md text-label-md font-bold shadow-sm active:scale-95 transition-transform disabled:opacity-50">Verify</button>
            </div>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1"><span className="font-label-lg text-label-lg text-on-surface font-bold">Try Sample Products</span><span className="font-label-sm text-label-sm text-on-surface-variant">Tap to test</span></div>
        <div className="grid grid-cols-2 gap-2">
          {presets.map((p) => (
            <button key={p.code} onClick={() => handlePreset(p.code)} className="bg-surface-container-lowest p-3 rounded-2xl text-left flex flex-col gap-1 shadow-sm active:scale-[0.98] transition-transform">
              <div className="flex items-center justify-between"><span className={`px-1.5 py-0.5 rounded-full font-label-sm text-label-sm font-bold ${p.tagColor}`}>{p.tag}</span><span className="material-symbols-outlined text-[16px] text-secondary">check_circle</span></div>
              <span className="font-label-md text-label-md text-on-surface font-bold truncate">{p.name}</span>
              <span className="font-body-sm text-body-sm text-on-surface-variant">Reg: {p.code}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="bg-surface-container-lowest rounded-3xl p-5 shadow-sm flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2"><span className="material-symbols-outlined text-[20px] text-primary">cloud_done</span><span className="font-headline-sm text-headline-sm text-on-surface font-bold">3 Verified Registries</span></div>
          <span className="font-label-sm text-label-sm text-secondary font-bold px-2 py-0.5 rounded-full bg-secondary-container">Synced</span>
        </div>
        <div className="flex flex-col gap-2 mt-1">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low">
            <div className="flex items-center gap-2.5"><span className="w-2.5 h-2.5 rounded-full bg-secondary"></span><div className="flex flex-col"><span className="font-label-md text-label-md font-bold text-on-surface">NAFDAC Greenbook Nigeria</span><span className="font-label-sm text-label-sm text-on-surface-variant">8,949 registered medical formulations</span></div></div>
            <span className="material-symbols-outlined text-[18px] text-secondary">verified_user</span>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low">
            <div className="flex items-center gap-2.5"><span className="w-2.5 h-2.5 rounded-full bg-secondary"></span><div className="flex flex-col"><span className="font-label-md text-label-md font-bold text-on-surface">Open Food Facts Africa</span><span className="font-label-sm text-label-sm text-on-surface-variant">4M+ packaged consumer goods</span></div></div>
            <span className="material-symbols-outlined text-[18px] text-secondary">database</span>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low">
            <div className="flex items-center gap-2.5"><span className="w-2.5 h-2.5 rounded-full bg-secondary"></span><div className="flex flex-col"><span className="font-label-md text-label-md font-bold text-on-surface">GS1 Barcode Global Ledger</span><span className="font-label-sm text-label-sm text-on-surface-variant">GTIN, EAN-13 & UPC verified</span></div></div>
            <span className="material-symbols-outlined text-[18px] text-secondary">barcode</span>
          </div>
        </div>
      </section>

      <section className="bg-gradient-to-br from-tertiary-container/10 via-surface-container-lowest to-surface-container-lowest rounded-3xl p-5 shadow-sm flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center shrink-0"><AlertTriangle className="w-[22px] h-[22px]" /></div>
          <div className="flex flex-col"><span className="font-headline-sm text-headline-sm text-tertiary font-bold">Suspicious or Expired?</span><span className="font-body-sm text-body-sm text-on-surface-variant mt-0.5 leading-snug">Report fake batches directly to the National Pharmacovigilance Centre anonymously.</span></div>
        </div>
        <a href="tel:08006233221" className="w-full flex items-center justify-between p-3 rounded-2xl bg-tertiary-fixed text-on-tertiary-fixed font-label-lg text-label-lg font-bold shadow-sm active:scale-[0.98] transition-transform">
          <div className="flex items-center gap-2"><Phone className="w-[20px] h-[20px]" /><span>NAFDAC Hotline: 0800-NAFDAC-1</span></div>
          <span className="font-label-sm text-label-sm uppercase px-2 py-0.5 rounded-full bg-on-tertiary-fixed text-on-tertiary font-extrabold">Toll Free</span>
        </a>
      </section>

      <FooterLinks onOpenModal={onOpenLegal} />
    </div>
  );
};

// ============================================================================
// CAMERA CAPTURE (FIXED: Shows Image + OCR Result Immediately)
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
  const [scanMode, setScanMode] = useState<'nafdac' | 'barcode' | 'ai'>('nafdac');
  const [torchOn, setTorchOn] = useState(false);
  const [geminiAnalysis, setGeminiAnalysis] = useState<any>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  
  // NEW: State for immediate OCR feedback
  const [detectedText, setDetectedText] = useState<string>('');
  const [ocrConfidence, setOcrConfidence] = useState<number>(0);

  useEffect(() => {
    let isMounted = true;
    const initCamera = async () => {
      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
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
        setError('Could not access camera. Please check permissions.');
        setIsLoading(false);
      }
    };
    initCamera();
    return () => { isMounted = false; if (streamRef.current) { streamRef.current.getTracks().forEach(track => track.stop()); streamRef.current = null; } };
  }, []);

  const capturePhoto = useCallback(async () => {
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
    
    // Stop camera stream to save battery
    if (streamRef.current) { streamRef.current.getTracks().forEach(track => track.stop()); streamRef.current = null; }
    
    setCapturedImage(imageData);
    setCameraReady(false);
    setDetectedText('Scanning...');
    setOcrConfidence(0);

    // Run OCR immediately in background
    try {
      const ocrResult = await extractFromImage(imageData);
      const found = ocrResult.nafdacNumber || ocrResult.barcode || ocrResult.batchNumber;
      if (found) {
        setDetectedText(found);
        setOcrConfidence(ocrResult.confidence);
      } else {
        setDetectedText('No code detected. Try manual entry.');
      }
    } catch (err) {
      setDetectedText('OCR failed.');
    }

    // If AI mode, also run Gemini
    if (scanMode === 'ai') {
      setIsAnalyzing(true);
      try {
        const response = await fetch('/api/verify-image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageBase64: imageData }) });
        if (!response.ok) throw new Error('API failed');
        const data = await response.json();
        if (data.success) setGeminiAnalysis(data.analysis);
      } catch (err) {
        console.error('[Gemini] Error:', err);
        setError('AI analysis failed. Check API key.');
      } finally {
        setIsAnalyzing(false);
      }
    }
  }, [scanMode]);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      setCapturedImage(result);
      setCameraReady(false);
      setDetectedText('Processing uploaded image...');
      // Run OCR on upload
      extractFromImage(result).then(ocr => {
        const found = ocr.nafdacNumber || ocr.barcode;
        setDetectedText(found || 'No code found');
        setOcrConfidence(ocr.confidence);
      });
    };
    reader.readAsDataURL(file);
  };

  const retakePhoto = () => {
    setCapturedImage(null);
    setGeminiAnalysis(null);
    setDetectedText('');
    setError(null);
    setIsLoading(true);
    setTimeout(() => { window.location.reload(); }, 100);
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col relative">
      <header className="fixed top-0 w-full z-50 pt-safe bg-surface/80 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
        <div className="h-16 px-space-md max-w-[480px] mx-auto flex items-center justify-between">
          <button onClick={onBack} className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors active:scale-95"><ArrowLeft className="w-6 h-6" /></button>
          <h1 className="font-headline-sm text-headline-sm text-on-surface truncate">Smart Scanner</h1>
          <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shrink-0"><span className="material-symbols-outlined text-on-primary text-[18px]">person</span></div>
        </div>
      </header>

      <main className="flex-1 flex flex-col relative w-full max-w-[480px] mx-auto px-space-md pt-16 bg-surface pb-safe">
        <div className="flex flex-col w-full pb-6 space-y-4">
          
          {/* MODE SWITCHER (Only show if no image captured yet) */}
          {!capturedImage && (
            <div className="flex items-center justify-center w-full pt-1">
              <div className="inline-flex p-1 bg-surface-container rounded-full shadow-inner gap-1">
                {(['nafdac', 'barcode', 'ai'] as const).map((mode) => (
                  <button key={mode} onClick={() => setScanMode(mode)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label-md transition-all active:scale-95 ${scanMode === mode ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant'}`}>
                    <span className="material-symbols-outlined text-[16px]">{mode === 'nafdac' ? 'document_scanner' : mode === 'barcode' ? 'barcode_scanner' : 'auto_awesome'}</span>
                    <span>{mode === 'nafdac' ? 'NAFDAC' : mode === 'barcode' ? 'Barcode' : 'AI Vision'}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* VIEWFINDER OR IMAGE PREVIEW */}
          <div className="relative w-full rounded-3xl overflow-hidden shadow-xl aspect-[4/5] bg-inverse-surface flex flex-col justify-between p-4">
            {!capturedImage ? (
              <>
                <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" style={{ opacity: cameraReady && !error ? 1 : 0 }} />
                <div className="absolute inset-0 bg-gradient-to-b from-inverse-surface/80 via-transparent to-inverse-surface/90 pointer-events-none"></div>
                <div className="relative z-10 flex items-center justify-between w-full">
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-inverse-surface/85 backdrop-blur-md shadow-md">
                    <span className="w-2 h-2 rounded-full bg-secondary-container animate-ping"></span>
                    <span className="text-inverse-on-surface font-label-sm">{scanMode === 'nafdac' ? 'Align NAFDAC No.' : scanMode === 'barcode' ? 'Align barcode' : 'Point at product'}</span>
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
              </>
            ) : (
              // IMAGE PREVIEW MODE
              <>
                <img src={capturedImage} alt="Captured product" className="absolute inset-0 w-full h-full object-contain bg-black" />
                <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/80 pointer-events-none"></div>
                
                {/* Detected Info Overlay */}
                <div className="relative z-10 mt-4 bg-surface-container-lowest/90 backdrop-blur-md rounded-2xl p-4 shadow-lg border border-primary/20">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="material-symbols-outlined text-primary text-[20px]">{detectedText.includes('No') || detectedText.includes('failed') ? 'error' : 'check_circle'}</span>
                    <span className="font-label-md text-label-md text-on-surface font-bold">Scan Result</span>
                  </div>
                  <p className="font-headline-sm text-headline-sm text-primary font-bold break-all">{detectedText}</p>
                  {ocrConfidence > 0 && <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">Confidence: {Math.round(ocrConfidence)}%</p>}
                </div>

                {/* AI Analysis Overlay (if available) */}
                {geminiAnalysis && (
                  <div className="absolute bottom-24 left-4 right-4 z-20 bg-surface-container-lowest/95 backdrop-blur-md rounded-2xl p-4 shadow-xl max-h-[40%] overflow-y-auto">
                    <h4 className="font-label-lg text-label-lg text-on-surface font-bold mb-2 flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary text-[18px]">auto_awesome</span>AI Analysis
                    </h4>
                    <p className="font-body-sm text-body-sm text-on-surface mb-2"><strong>Product:</strong> {geminiAnalysis.productName}</p>
                    <div className="space-y-1">
                      {geminiAnalysis.redFlags?.map((flag: string, i: number) => (
                        <div key={i} className="flex items-start gap-1 text-body-sm text-tertiary">
                          <span className="material-symbols-outlined text-[14px] mt-0.5">warning</span><span>{flag}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* ACTION BUTTONS */}
          <div className="bg-surface-container-low rounded-2xl p-4 flex items-center justify-center gap-6">
            {!capturedImage ? (
              <>
                <button onClick={() => fileInputRef.current?.click()} className="w-14 h-14 bg-surface-container flex items-center justify-center rounded-full active:scale-95"><span className="material-symbols-outlined text-on-surface-variant text-[24px]">photo_library</span></button>
                <button onClick={capturePhoto} disabled={!cameraReady} className="w-20 h-20 bg-primary rounded-full flex items-center justify-center shadow-[0_4px_16px_rgba(88,53,176,0.35)] active:scale-95 disabled:opacity-50">
                  <div className="w-16 h-16 bg-on-primary rounded-full flex items-center justify-center"><Camera className="w-8 h-8 text-primary" /></div>
                </button>
                <button onClick={onBack} className="w-14 h-14 bg-surface-container flex items-center justify-center rounded-full active:scale-95"><span className="material-symbols-outlined text-on-surface-variant text-[24px]">close</span></button>
              </>
            ) : (
              <>
                <button onClick={retakePhoto} className="w-14 h-14 bg-surface-container flex items-center justify-center rounded-full active:scale-95"><RefreshCw className="w-6 h-6 text-on-surface-variant" /></button>
                <button onClick={() => capturedImage && onCapture(capturedImage)} className="flex-1 h-14 bg-primary text-on-primary rounded-2xl font-label-lg font-bold flex items-center justify-center gap-2 shadow-lg active:scale-95">
                  <span className="material-symbols-outlined text-[20px]">security</span>Verify Now
                </button>
              </>
            )}
          </div>

          {error && <div className="bg-error-container text-on-error-container px-4 py-3 rounded-xl flex items-center gap-2"><AlertCircle className="w-5 h-5" /><span>{error}</span></div>}
        </div>
      </main>
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
      <input ref={fileInputRef} type="file" accept="image/*" capture="environment" onChange={handleFileUpload} className="hidden" aria-hidden="true" />
    </div>
  );
};


// ============================================================================
// MANUAL & BARCODE ENTRY
// ============================================================================

const ManualCheck: React.FC<{ onSubmit: (n: string) => void; onBack: () => void }> = ({ onSubmit, onBack }) => {
  const [val, setVal] = useState('');
  const [err, setErr] = useState('');

  const handleNafdacChange = (value: string) => {
    const cleaned = value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (cleaned.length > 2 && !cleaned.includes('-') && cleaned.length <= 10) {
      setVal(`${cleaned.slice(0, 2)}-${cleaned.slice(2)}`);
    } else {
      setVal(cleaned);
    }
    setErr('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!val.trim()) return setErr('Please enter a NAFDAC number');
    const validation = validateNafdacFormat(val);
    if (!validation.valid) return setErr('Invalid format. Use: A4-0123 or 04-1234');
    onSubmit(val.trim());
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50 to-white p-5 flex flex-col">
      <header className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="w-10 h-10 bg-white rounded-full shadow flex items-center justify-center"><ArrowLeft className="w-5 h-5" /></button>
        <h1 className="text-lg font-bold text-gray-900">NAFDAC Verification</h1>
      </header>
      <form onSubmit={handleSubmit} className="bg-white rounded-3xl shadow-lg p-6 space-y-4 flex-1">
        <div>
          <label className="block text-sm font-bold text-gray-700 mb-2">NAFDAC Registration Number *</label>
          <input value={val} onChange={e => handleNafdacChange(e.target.value)} placeholder="e.g. A4-0123" maxLength={10} className={`w-full px-4 py-4 text-lg font-mono border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 ${err ? 'border-red-300 bg-red-50' : 'border-gray-200'}`} />
          {err && <p className="text-red-500 text-xs mt-1 flex items-center gap-1"><AlertCircle className="w-3 h-3" /> {err}</p>}
          <p className="text-xs text-gray-500 mt-2">Format: XX-XXXX (e.g., A4-0123, 04-1234)</p>
        </div>
        <button type="submit" disabled={!val} className={`w-full py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 transition-all ${val ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-200 text-gray-400'}`}><Search className="w-5 h-5" /> Verify Product</button>
        <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4 mt-4">
          <p className="text-xs text-blue-800 font-bold mb-2">Example NAFDAC Numbers (tap to try):</p>
          <div className="flex flex-wrap gap-2">{['A4-0123', '04-0123', '01-2345', 'A2-0789'].map(n => <button key={n} type="button" onClick={() => setVal(n)} className="px-3 py-1.5 bg-white border border-blue-200 rounded-lg text-xs font-mono text-blue-700">{n}</button>)}</div>
        </div>
      </form>
    </div>
  );
};

const BarcodeEntry: React.FC<{ onSubmit: (b: string) => void; onBack: () => void }> = ({ onSubmit, onBack }) => {
  const [val, setVal] = useState('');
  const [err, setErr] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const c = val.replace(/[\s-]/g, '');
    if (c.length < 8 || c.length > 14) return setErr('Barcode should be 8-14 digits');
    if (!/^\d+$/.test(c)) return setErr('Barcode should contain only numbers');
    onSubmit(c);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-purple-50 to-white p-5 flex flex-col">
      <header className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="w-10 h-10 bg-white rounded-full shadow flex items-center justify-center"><ArrowLeft className="w-5 h-5" /></button>
        <h1 className="text-lg font-bold text-gray-900">Barcode Verification</h1>
      </header>
      <form onSubmit={handleSubmit} className="bg-white rounded-3xl shadow-lg p-6 space-y-4 flex-1">
        <div>
          <label className="block text-sm font-bold text-gray-700 mb-2">Barcode Number *</label>
          <input value={val} onChange={e => { setVal(e.target.value.replace(/\D/g, '')); setErr(''); }} placeholder="e.g. 6156000100158" maxLength={14} inputMode="numeric" className={`w-full px-4 py-4 text-lg font-mono border-2 rounded-xl focus:outline-none ${err ? 'border-red-300' : 'border-gray-200'}`} />
          {err && <p className="text-red-500 text-xs mt-1">{err}</p>}
        </div>
        <button type="submit" disabled={!val} className={`w-full py-4 rounded-xl font-bold text-lg ${val ? 'bg-purple-600 text-white' : 'bg-gray-200 text-gray-400'}`}>Verify Barcode</button>
      </form>
    </div>
  );
};

// ============================================================================
// PROCESSING SCREEN
// ============================================================================

const ProcessingScreen: React.FC<{ stage: ProcessingStage; source?: string }> = ({ stage, source }) => (
  <div className="min-h-screen bg-gray-900 flex flex-col items-center justify-center p-6 text-white">
    <div className="w-24 h-24 rounded-full border-4 border-[#6cf8bb]/30 border-t-[#6cf8bb] animate-spin mb-6 flex items-center justify-center"><Database className="w-10 h-10 text-[#6cf8bb]" /></div>
    <h2 className="text-xl font-bold mb-2 capitalize">{stage.replace('_', ' ')}...</h2>
    {source && <p className="text-[#6cf8bb] text-sm mb-8">Checking: {source}</p>}
    <div className="w-full max-w-xs space-y-2">
      {['Analyzing Input', 'Checking Sources', 'Verifying Product', 'Generating Results'].map((s, i) => (
        <div key={s} className={`flex items-center gap-3 p-3 rounded-xl ${i <= ['analyzing', 'extracting', 'verifying', 'completing'].indexOf(stage) ? 'bg-[#6cf8bb]/10 border border-[#6cf8bb]/30' : 'bg-transparent'}`}>
          <CheckCircle className={`w-5 h-5 ${i < ['analyzing', 'extracting', 'verifying', 'completing'].indexOf(stage) ? 'text-[#6cf8bb]' : 'text-gray-600'}`} />
          <span className={`text-sm ${i <= ['analyzing', 'extracting', 'verifying', 'completing'].indexOf(stage) ? 'text-[#6cf8bb]' : 'text-gray-500'}`}>{s}</span>
        </div>
      ))}
    </div>
  </div>
);

// ============================================================================
// RESULTS DASHBOARD
// ============================================================================



const ResultsDashboard: React.FC<{ result: VerificationResult; onNav: (s: AppScreen) => void; onRescan: () => void }> = ({ result, onNav, onRescan }) => {
  const isSafe = result.overallStatus === 'safe';
  const isWarn = result.overallStatus === 'warning';
  const isFake = result.overallStatus === 'counterfeit';
  const [pdfLoading, setPdfLoading] = useState(false);
  
  const cfg = isSafe 
    ? { g: 'from-green-50 to-white', c: 'bg-green-100 text-green-800', t: 'Verified ✓', h: 'Authentic Product', s: `${result.details.sourcesFound} sources confirmed.` } 
    : isWarn 
    ? { g: 'from-amber-50 to-white', c: 'bg-amber-100 text-amber-800', t: 'Warning ⚠', h: 'Limited Data', s: 'Exercise caution.' } 
    : { g: 'from-red-50 to-white', c: 'bg-red-100 text-red-800', t: 'Counterfeit ✕', h: 'Likely Fake', s: 'HIGH RISK. Do not use.' };

  const getTips = () => {
    const n = (result.productName || '').toLowerCase();
    if (n.includes('paracetamol')) return ['Check for holographic Emzor seal on box flap.', 'Verify dot-matrix batch number (not sticker).', 'Blister pack foil must be intact.'];
    if (n.includes('indomie')) return ['Verify Dufil Prima Foods logo is sharp.', 'Check net weight matches package size.', 'Look for NAFDAC number on back panel.'];
    return ['Check packaging quality and print clarity.', 'Verify NAFDAC number matches product name.', 'Look for holographic security seals.'];
  };

  const shareAsPDF = async () => {
    setPdfLoading(true);
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF();
      
      // Header
      doc.setFillColor(64, 21, 152);
      doc.rect(0, 0, 210, 40, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(24);
      doc.text('ConfirmAm Verification Report', 105, 20, { align: 'center' });
      doc.setFontSize(12);
      doc.text('Product Authenticity Certificate', 105, 30, { align: 'center' });
      
      // Content
      doc.setTextColor(0, 0, 0);
      doc.setFontSize(14);
      doc.text(`Verification Result: ${cfg.h}`, 20, 60);
      
      doc.setFontSize(12);
      doc.text(`Product: ${result.productName || 'Unknown'}`, 20, 75);
      doc.text(`NAFDAC Number: ${result.nafdacNumber || 'N/A'}`, 20, 85);
      doc.text(`Manufacturer: ${result.manufacturer || 'Unknown'}`, 20, 95);
      doc.text(`Confidence Score: ${Math.round(result.overallConfidence)}%`, 20, 105);
      doc.text(`Status: ${cfg.t}`, 20, 115);
      doc.text(`Date: ${new Date().toLocaleString('en-NG')}`, 20, 125);
      
      // Sources
      doc.setFontSize(14);
      doc.text('Verification Sources:', 20, 145);
      doc.setFontSize(11);
      result.sources.forEach((source, idx) => {
        doc.text(`${idx + 1}. ${source.name}: ${source.status.replace('_', ' ')}`, 25, 155 + (idx * 8));
      });
      
      // Footer
      doc.setFontSize(10);
      doc.setTextColor(128, 128, 128);
      doc.text('Generated by ConfirmAm - confirmam.vercel.app', 105, 280, { align: 'center' });
      
      // Save and share
      const pdfBlob = doc.output('blob');
      const pdfUrl = URL.createObjectURL(pdfBlob);
      
      // Try to share via WhatsApp
      const text = `ConfirmAm Verification Report: ${cfg.h} for ${result.productName || 'Unknown'}. Confidence: ${Math.round(result.overallConfidence)}%. PDF attached.`;
      const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
      
      // Download PDF
      const link = document.createElement('a');
      link.href = pdfUrl;
      link.download = `ConfirmAm_Report_${Date.now()}.pdf`;
      link.click();
      
      // Open WhatsApp
      setTimeout(() => {
        window.open(whatsappUrl, '_blank');
      }, 500);
      
      URL.revokeObjectURL(pdfUrl);
    } catch (error) {
      console.error('PDF generation failed:', error);
      alert('Failed to generate PDF. Please try again.');
    } finally {
      setPdfLoading(false);
    }
  };

  return (
    <div className={`min-h-screen bg-gradient-to-b ${cfg.g}`}>
      {/* Header with Back Button */}
      <header className="fixed top-0 w-full z-50 pt-safe bg-white/90 backdrop-blur-xl shadow-sm">
        <div className="h-16 px-4 max-w-md mx-auto flex items-center justify-between">
          <button onClick={() => onNav('home')} className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center active:scale-95">
            <ArrowLeft className="w-5 h-5 text-gray-900" />
          </button>
          <h1 className="font-bold text-gray-900">Verification Result</h1>
          <div className="w-10" />
        </div>
      </header>

      <div className="max-w-md mx-auto bg-white rounded-3xl shadow-xl overflow-hidden mt-20 mb-8">
        <div className={`${isSafe ? 'bg-green-600' : isWarn ? 'bg-amber-500' : 'bg-red-600'} p-6 text-white text-center`}>
          <div className="w-20 h-20 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-3"><CheckCircle className="w-10 h-10" /></div>
          <div className="inline-block bg-white/20 px-4 py-1 rounded-full mb-2"><span className="font-bold text-sm">{cfg.t}</span></div>
          <h1 className="text-2xl font-bold">{cfg.h}</h1>
          <p className="text-sm opacity-90 mt-1">{result.productName || 'Unknown Product'}</p>
          <div className="mt-4 bg-white/20 rounded-xl p-3 flex justify-between items-center">
            <span className="text-sm font-medium">Confidence</span>
            <span className="font-bold text-lg">{Math.round(result.overallConfidence)}%</span>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {isSafe && (
            <div className="bg-[#e8ddff] border border-[#401598]/20 rounded-2xl p-4">
              <h3 className="font-bold text-[#401598] mb-2 flex items-center gap-2"><span className="material-symbols-outlined text-[18px]">visibility</span> Visual Verification Guide</h3>
              <ul className="space-y-2">{getTips().map((t, i) => <li key={i} className="flex items-start gap-2 text-sm text-gray-800"><CheckCircle className="w-4 h-4 text-[#006c49] mt-0.5 shrink-0" />{t}</li>)}</ul>
            </div>
          )}

          {result.nafdacNumber && <div className="bg-gray-50 rounded-xl p-3 flex justify-between"><span className="text-gray-500 text-sm">NAFDAC Reg. No</span><span className="font-mono font-bold text-gray-900">{result.nafdacNumber}</span></div>}
          {result.manufacturer && <div className="bg-gray-50 rounded-xl p-3 flex justify-between"><span className="text-gray-500 text-sm">Manufacturer</span><span className="text-gray-900 text-sm text-right">{result.manufacturer}</span></div>}
          {result.batchNumber && <div className="bg-gray-50 rounded-xl p-3 flex justify-between"><span className="text-gray-500 text-sm">Batch No.</span><span className="font-mono text-gray-900">{result.batchNumber}</span></div>}
          {result.expiryDate && <div className="bg-gray-50 rounded-xl p-3 flex justify-between"><span className="text-gray-500 text-sm">Expiry Date</span><span className="font-bold text-red-600">{result.expiryDate}</span></div>}
          
          <div className="space-y-2">
            <h3 className="font-bold text-gray-900 text-sm">Verification Sources</h3>
            {result.sources.map(s => <SourceCard key={s.id} source={s} />)}
          </div>

          <div className="flex flex-col gap-3 pt-2">
            <button onClick={onRescan} className="w-full h-12 bg-[#401598] text-white rounded-xl font-bold flex items-center justify-center gap-2 active:scale-95"><span className="material-symbols-outlined text-[20px]">qr_code_scanner</span> Scan Another Item</button>
            <button onClick={shareAsPDF} disabled={pdfLoading} className="w-full h-12 bg-[#25D366] text-white rounded-xl font-bold flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50">
              {pdfLoading ? <><span className="material-symbols-outlined text-[20px] animate-spin">progress_activity</span>Generating PDF...</> : <><span className="material-symbols-outlined text-[20px]">picture_as_pdf</span> Share as PDF on WhatsApp</>}
            </button>
            {isFake && <button onClick={() => onNav('report')} className="w-full h-12 bg-red-600 text-white rounded-xl font-bold flex items-center justify-center gap-2 active:scale-95"><Megaphone className="w-5 h-5" /> Report to NAFDAC IED</button>}
          </div>
        </div>
      </div>
    </div>
  );
};



// ============================================================================
// REPORT SCREEN (FIXED: Auto-fills Store/Market)
// ============================================================================

const ReportScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [prod, setProd] = useState('');
  const [naf, setNaf] = useState('');
  const [flags, setFlags] = useState<string[]>([]);
  const [state, setState] = useState('');
  const [market, setMarket] = useState('');
  const [anon, setAnon] = useState(true);
  const [loc, setLoc] = useState<any>(null);
  const [locLoad, setLocLoad] = useState(false);
  const [success, setSuccess] = useState(false);
  const [ticket, setTicket] = useState('');

  const toggleFlag = (id: string) => setFlags(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);

  const detectLoc = () => {
    setLocLoad(true);
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const { latitude, longitude } = pos.coords;
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&addressdetails=1&zoom=18`);
        const data = await res.json();
        const addr = data.address || {};
        setLoc({ lat: latitude, lng: longitude, address: data.display_name });
        
        // Auto-fill State
        const s = (addr.state || addr.region || '').toLowerCase();
        if (s.includes('lagos')) setState('lagos');
        else if (s.includes('abuja')) setState('abuja');
        else if (s.includes('kano')) setState('kano');
        else if (s.includes('rivers')) setState('rivers');
        else if (s.includes('anambra')) setState('anambra');
        else if (s.includes('oyo')) setState('oyo');
        else setState('other');

        // Auto-fill Market/Store
        const poi = addr.shop || addr.amenity || addr.building || addr.tourism;
        if (poi) setMarket(poi);
        else {
          const road = addr.road || addr.highway;
          const sub = addr.suburb || addr.village || addr.neighbourhood;
          if (road && sub) setMarket(`${sub} (near ${road})`);
          else if (road) setMarket(road);
          else if (sub) setMarket(sub);
        }
      } catch { setLoc({ lat: latitude, lng: longitude }); } finally { setLocLoad(false); }
    }, () => setLocLoad(false), { enableHighAccuracy: true });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const newTicket = '#IED-' + Math.floor(10000 + Math.random() * 90000);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      await supabase.from('reports').insert([{
        user_id: user?.id,
        ticket_id: newTicket,
        product_name: prod,
        nafdac_number: naf || null,
        anomalies: flags.length > 0 ? flags : null,
        state: state || null,
        market_spot: market || null,
        location_lat: loc?.lat || null,
        location_lng: loc?.lng || null,
        location_address: loc?.address || null,
        is_anonymous: anon
      }]);
      setTicket(newTicket);
      setSuccess(true);
    } catch { alert('Failed to submit report. Please try again.'); }
  };

  if (success) return (
    <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
      <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mb-4"><CheckCircle className="w-10 h-10 text-green-600" /></div>
      <h2 className="text-2xl font-bold text-gray-900 mb-2">Report Lodged</h2>
      <p className="text-gray-500 mb-6">Dossier <span className="font-bold text-[#401598]">{ticket}</span> queued for NAFDAC IED enforcement.</p>
      <button onClick={onBack} className="w-full h-12 bg-[#401598] text-white rounded-xl font-bold">Done</button>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 p-5 pb-24">
      <header className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="w-10 h-10 bg-white rounded-full shadow flex items-center justify-center"><ArrowLeft className="w-5 h-5" /></button>
        <h1 className="text-lg font-bold">Report Counterfeit</h1>
      </header>
      <form onSubmit={submit} className="space-y-4">
        <div className="bg-white rounded-2xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-gray-900">1. Product Details</h2>
          <input value={prod} onChange={e => setProd(e.target.value)} required placeholder="Product Name *" className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#401598] outline-none" />
          <input value={naf} onChange={e => setNaf(e.target.value.toUpperCase())} placeholder="NAFDAC Number (Optional)" className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#401598] outline-none" />
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-gray-900">2. Red Flags</h2>
          <div className="flex flex-wrap gap-2">
            {['Faded packaging', 'Suspicious smell', 'No NAFDAC number', 'Expired/Relabelled', 'Mismatched barcode'].map((f, i) => (
              <button key={i} type="button" onClick={() => toggleFlag(f)} className={`px-3 py-2 rounded-full text-xs font-bold ${flags.includes(f) ? 'bg-[#401598] text-white' : 'bg-gray-100 text-gray-600'}`}>{f}</button>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-gray-900">3. Location</h2>
          <button type="button" onClick={detectLoc} disabled={locLoad} className="w-full p-3 bg-[#6cf8bb]/20 text-[#006c49] rounded-xl font-bold flex items-center justify-center gap-2 disabled:opacity-50">
            <span className="material-symbols-outlined text-[18px]">{locLoad ? 'hourglass_empty' : 'my_location'}</span> {locLoad ? 'Detecting...' : 'Auto-Detect Location'}
          </button>
          {loc && <div className="bg-green-50 p-3 rounded-xl text-xs text-green-800"><p className="font-bold">Location Detected:</p><p className="truncate">{loc.address}</p>{market && <p className="mt-1 font-bold">Store/Market auto-filled: {market}</p>}</div>}
          <select value={state} onChange={e => setState(e.target.value)} required className="w-full p-3 border border-gray-200 rounded-xl outline-none">
            <option value="">Select State *</option>
            <option value="lagos">Lagos</option><option value="abuja">Abuja</option><option value="kano">Kano</option>
            <option value="rivers">Rivers</option><option value="anambra">Anambra</option><option value="oyo">Oyo</option><option value="other">Other</option>
          </select>
          <input value={market} onChange={e => setMarket(e.target.value)} required placeholder="Store / Marketplace Name *" className="w-full p-3 border border-gray-200 rounded-xl outline-none" />
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-sm flex items-center justify-between">
          <span className="font-bold text-gray-900">Submit Anonymously</span>
          <button type="button" onClick={() => setAnon(!anon)} className={`w-12 h-7 rounded-full p-1 transition-colors ${anon ? 'bg-[#401598]' : 'bg-gray-300'}`}>
            <div className={`w-5 h-5 bg-white rounded-full shadow transform transition-transform ${anon ? 'translate-x-5' : 'translate-x-0'}`}></div>
          </button>
        </div>

        <button type="submit" className="w-full h-14 bg-red-600 text-white rounded-2xl font-bold text-lg shadow-lg active:scale-95 flex items-center justify-center gap-2"><span className="material-symbols-outlined">send</span> Escalate to NAFDAC IED</button>
      </form>
    </div>
  );
};

// ============================================================================
// HISTORY SCREEN
// ============================================================================


const HistoryScreen: React.FC<{ onVerify: (i: VerificationInput) => void }> = ({ onVerify }) => {
  const [hist, setHist] = useState<any[]>([]);
  const [filter, setFilter] = useState<'all' | 'safe' | 'counterfeit' | 'warning'>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (user) { const r = await getHistory(user.id); setHist(r || []); }
      else { const l = localStorage.getItem('confirmam_history'); if(l) setHist(JSON.parse(l)); }
      setLoading(false);
    })();
  }, []);

  const filteredHist = hist.filter(h => filter === 'all' || h.status === filter);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'safe': return { name: 'verified', bg: 'bg-green-100 text-green-700', label: 'Genuine' };
      case 'counterfeit': return { name: 'block', bg: 'bg-red-100 text-red-700', label: 'Fake' };
      case 'warning': return { name: 'warning', bg: 'bg-amber-100 text-amber-700', label: 'Warning' };
      default: return { name: 'hourglass_empty', bg: 'bg-gray-100 text-gray-700', label: 'Pending' };
    }
  };

  if (loading) return <div className="min-h-screen flex items-center justify-center"><div className="w-12 h-12 border-4 border-primary/30 border-t-primary rounded-full animate-spin"></div></div>;

  return (
    <div className="min-h-screen bg-gray-50 p-5">
      <h1 className="text-2xl font-bold text-gray-900 mb-4">Verification History</h1>
      
      {/* Filter Buttons */}
      <div className="flex gap-2 mb-4 overflow-x-auto pb-2">
        {[
          { key: 'all', label: 'All', count: hist.length },
          { key: 'safe', label: 'Genuine', count: hist.filter(h => h.status === 'safe').length },
          { key: 'counterfeit', label: 'Fake', count: hist.filter(h => h.status === 'counterfeit').length },
          { key: 'warning', label: 'Warning', count: hist.filter(h => h.status === 'warning').length },
        ].map(f => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key as any)}
            className={`px-4 py-2 rounded-full font-bold text-sm whitespace-nowrap transition-all ${
              filter === f.key ? 'bg-[#401598] text-white shadow-lg' : 'bg-white text-gray-600 border border-gray-200'
            }`}
          >
            {f.label} ({f.count})
          </button>
        ))}
      </div>

      {filteredHist.length === 0 ? (
        <div className="text-center py-20 text-gray-500">
          <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <span className="material-symbols-outlined text-4xl text-gray-400">history</span>
          </div>
          <p className="font-bold">No {filter === 'all' ? '' : filter} records found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredHist.map((h: any) => {
            const status = getStatusIcon(h.status);
            return (
              <div key={h.id} onClick={() => onVerify(h.input_type === 'nafdac' ? { nafdacNumber: h.input } : { barcode: h.input })} className="bg-white p-4 rounded-2xl shadow-sm flex items-center gap-4 active:scale-95 cursor-pointer transition-all">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${status.bg}`}>
                  <span className="material-symbols-outlined text-2xl">{status.name}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-gray-900 truncate">{h.product_name || 'Unknown'}</h4>
                  <p className="text-xs text-gray-500 truncate">{h.input_type}: {h.input}</p>
                  <p className="text-[10px] text-gray-400 mt-1">{new Date(h.created_at).toLocaleDateString('en-NG', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                </div>
                <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${status.bg}`}>{status.label}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};


// ============================================================================
// PROFILE SCREEN
// ============================================================================

const ProfileScreen: React.FC<{ 
  user: UserProfile; 
  onUpdate: (u: UserProfile) => void; 
  onSignOut: () => void; 
  onNav: (s: AppScreen) => void; 
  onOpenLegal: (t: LegalType) => void 
}> = ({ user, onUpdate, onSignOut, onNav, onOpenLegal }) => {
  
  const toggleRecall = async () => { 
    const u = {...user, recallAlertsEnabled: !user.recallAlertsEnabled}; 
    onUpdate(u); 
    if(user.id) await updateProfile(user.id, {recall_alerts_enabled: u.recallAlertsEnabled}); 
  };

  const signOut = async () => { 
    if(window.confirm('Sign out?')) { 
      await supabase.auth.signOut(); 
      onSignOut(); 
    } 
  };

  const delAcc = async () => { 
    if(window.confirm('Delete account permanently? This cannot be undone.')) { 
      if(user.id) { 
        await supabase.from('profiles').delete().eq('id',user.id); 
        await supabase.from('verification_history').delete().eq('user_id',user.id); 
        await supabase.from('reports').delete().eq('user_id',user.id); 
      } 
      await supabase.auth.signOut(); 
      onSignOut(); 
    } 
  };

  return (
    <div className="min-h-screen bg-surface p-5 pb-24">
      <div className="bg-surface-container-lowest rounded-3xl p-5 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)] mb-4 relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-36 h-36 rounded-full bg-primary-fixed/40 blur-2xl pointer-events-none"></div>
        <div className="flex items-center gap-4 relative z-10">
          <div className="w-16 h-16 bg-primary-fixed rounded-2xl flex items-center justify-center relative">
            <span className="material-symbols-outlined text-primary text-3xl">person</span>
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-secondary text-on-secondary flex items-center justify-center shadow-sm">
              <span className="material-symbols-outlined text-[14px]" style={{fontVariationSettings: "'FILL' 1"}}>verified</span>
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="font-headline-sm text-headline-sm text-on-surface font-bold truncate">{user.fullName}</h1>
            <p className="text-sm text-on-surface-variant flex items-center gap-1.5 mt-0.5"><span className="material-symbols-outlined text-[14px]">phone_iphone</span>{user.phone}</p>
            <p className="text-sm text-on-surface-variant flex items-center gap-1.5"><span className="material-symbols-outlined text-[14px]">mail</span>{user.email}</p>
          </div>
        </div>
        <div className="mt-4 pt-3.5 flex items-center justify-between bg-primary-fixed/50 rounded-2xl px-3.5 py-2 relative z-10">
          <span className="font-label-md text-label-md text-on-primary-fixed font-bold">
            {user.role==='merchant'?'Licensed Pharmacist':'Community Vigilance Scout'} • Tier 2
          </span>
          <span className="bg-surface-container-lowest px-2 py-0.5 rounded-full text-[10px] font-bold text-primary shadow-xs">Top 5%</span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2.5 mb-4">
        <div className="bg-surface-container-lowest rounded-2xl p-3 shadow-[0_4px_16px_rgba(88,53,176,0.04)] text-center">
          <div className="w-7 h-7 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center mx-auto mb-1.5">
            <span className="material-symbols-outlined text-[16px]" style={{fontVariationSettings: "'FILL' 1"}}>check_circle</span>
          </div>
          <p className="font-headline-md text-headline-md text-on-surface font-extrabold leading-none">{user.scansVerified}</p>
          <p className="font-label-sm text-label-sm text-on-surface-variant mt-1 leading-tight">Scans</p>
        </div>
        <div className="bg-surface-container-lowest rounded-2xl p-3 shadow-[0_4px_16px_rgba(88,53,176,0.04)] text-center">
          <div className="w-7 h-7 rounded-full bg-error-container text-error flex items-center justify-center mx-auto mb-1.5">
            <span className="material-symbols-outlined text-[16px]" style={{fontVariationSettings: "'FILL' 1"}}>gpp_bad</span>
          </div>
          <p className="font-headline-md text-headline-md text-tertiary font-extrabold leading-none">{user.fakesCaught}</p>
          <p className="font-label-sm text-label-sm text-on-surface-variant mt-1 leading-tight">Fakes</p>
        </div>
        <div className="bg-surface-container-lowest rounded-2xl p-3 shadow-[0_4px_16px_rgba(88,53,176,0.04)] text-center">
          <div className="w-7 h-7 rounded-full bg-primary-fixed text-primary flex items-center justify-center mx-auto mb-1.5">
            <span className="material-symbols-outlined text-[16px]" style={{fontVariationSettings: "'FILL' 1"}}>volunteer_activism</span>
          </div>
          <p className="font-headline-md text-headline-md text-primary font-extrabold leading-none">₦0</p>
          <p className="font-label-sm text-label-sm text-on-surface-variant mt-1 leading-tight">Cost</p>
        </div>
      </div>

      <div className="bg-surface-container-lowest rounded-3xl p-5 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)] mb-4 space-y-2">
        <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold mb-3">Activity & Records</h2>
        <button onClick={() => onNav('history')} className="w-full p-3 rounded-2xl bg-surface-container-low hover:bg-surface-container transition-colors flex items-center justify-between text-left group">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-surface-container-lowest text-primary flex items-center justify-center shadow-xs"><span className="material-symbols-outlined text-[20px]">receipt_long</span></div>
            <div><p className="font-label-lg text-label-lg text-on-surface font-bold group-hover:text-primary transition-colors block">Verification Logbook</p><p className="font-body-sm text-body-sm text-on-surface-variant">{user.scansVerified} items scanned</p></div>
          </div>
          <span className="material-symbols-outlined text-on-surface-variant group-hover:translate-x-0.5 transition-transform text-[20px]">chevron_right</span>
        </button>
        <button onClick={() => onNav('report')} className="w-full p-3 rounded-2xl bg-surface-container-low hover:bg-surface-container transition-colors flex items-center justify-between text-left group">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-surface-container-lowest text-tertiary flex items-center justify-center shadow-xs"><span className="material-symbols-outlined text-[20px]">policy</span></div>
            <div><p className="font-label-lg text-label-lg text-on-surface font-bold group-hover:text-tertiary transition-colors block">NAFDAC Filings</p><p className="font-body-sm text-body-sm text-on-surface-variant">2 cases pending</p></div>
          </div>
          <span className="material-symbols-outlined text-on-surface-variant group-hover:translate-x-0.5 transition-transform text-[20px]">chevron_right</span>
        </button>
      </div>

      <div className="bg-surface-container-lowest rounded-3xl p-5 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)] mb-4 space-y-4">
        <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">Safety & Watch Focus</h2>
        <div className="flex items-center justify-between py-1">
          <div className="flex items-center gap-3 pr-2">
            <div className="w-8 h-8 rounded-full bg-surface-container-low text-secondary flex items-center justify-center shrink-0"><span className="material-symbols-outlined text-[18px]">chat</span></div>
            <div><p className="font-label-lg text-label-lg text-on-surface font-bold leading-tight">Recall Notifications</p><p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">Instant WhatsApp + SMS alerts</p></div>
          </div>
          <button onClick={toggleRecall} className={`w-12 h-7 rounded-full p-1 transition-colors duration-200 ${user.recallAlertsEnabled?'bg-primary':'bg-surface-container-highest'}`}>
            <div className={`w-5 h-5 bg-surface-container-lowest rounded-full shadow-md transform transition-transform duration-200 ${user.recallAlertsEnabled?'translate-x-5':'translate-x-0'}`}></div>
          </button>
        </div>
      </div>

      <div className="bg-surface-container-lowest rounded-3xl p-5 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)] mb-4 space-y-3">
        <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">Security & Support</h2>
        <a href="tel:08006233221" className="flex items-center justify-between p-2.5 rounded-2xl hover:bg-surface-container-low transition-colors">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0"><span className="material-symbols-outlined text-[18px]">support_agent</span></div>
            <div><p className="font-label-lg text-label-lg text-on-surface font-bold">NAFDAC Hotline</p><p className="font-body-sm text-body-sm text-on-surface-variant">0800-1-NAFDAC</p></div>
          </div>
          <span className="material-symbols-outlined text-secondary text-[20px]">call</span>
        </a>
      </div>

      <div className="bg-surface-container-lowest rounded-3xl p-5 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)] space-y-3">
        <button onClick={signOut} className="w-full h-12 bg-surface-container-low text-on-surface hover:bg-surface-container-high active:scale-[0.98] transition-all rounded-2xl font-label-lg font-bold flex items-center justify-center gap-2">
          <span className="material-symbols-outlined text-[20px]">logout</span> Sign Out
        </button>
        <button onClick={delAcc} className="w-full text-red-600 font-label-sm text-label-sm font-semibold hover:underline tracking-wide uppercase text-center pt-1">
          Delete Account & Data
        </button>
      </div>

      <FooterLinks onOpenModal={onOpenLegal} />
    </div>
  );
};

// ============================================================================
// AUTH SCREENS
// ============================================================================

const SignInScreen: React.FC<{ onSignIn: () => void; onGoSignUp: () => void; onBack: () => void }> = ({ onSignIn, onGoSignUp, onBack }) => {
  const [method, setMethod] = useState<'email'|'phone'>('email');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [pass, setPass] = useState('');
  const [load, setLoad] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setLoad(true);
    try {
      const credentials = method === 'email' 
        ? { email, password: pass } 
        : { phone: phone.startsWith('+234') ? phone : `+234${phone}`, password: pass };
      const { error } = await supabase.auth.signInWithPassword(credentials);
      if (error) throw error;
      onSignIn();
    } catch (e: any) { setErr(e.message || 'Login failed'); } finally { setLoad(false); }
  };

  return (
    <div className="min-h-screen bg-surface p-5 flex flex-col relative">
      <header className="fixed top-0 w-full z-50 pt-safe bg-surface/80 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
        <div className="h-16 px-space-md max-w-[480px] mx-auto flex items-center justify-between">
          <div className="flex items-center gap-space-xs">
            <button onClick={onBack} className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors active:scale-95"><ArrowLeft className="w-6 h-6" /></button>
            <h1 className="font-headline-sm text-headline-sm text-on-surface truncate">Sign In</h1>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label-sm text-label-sm uppercase font-bold tracking-wider">Secure</span>
        </div>
      </header>

      <div className="flex flex-col w-full pb-8 pt-16">
        <div className="relative flex flex-col items-center text-center pt-2 pb-6 px-space-xs">
          <div className="relative mb-3">
            <div className="w-16 h-16 rounded-3xl bg-surface-container-lowest shadow-md flex items-center justify-center relative">
              <div className="w-12 h-12 rounded-2xl bg-primary flex items-center justify-center text-on-primary shadow-sm">
                <span className="material-symbols-outlined text-[28px]" style={{fontVariationSettings: "'FILL' 1"}}>verified_user</span>
              </div>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm uppercase font-bold tracking-wider mb-2">
            <span className="w-2 h-2 rounded-full bg-secondary"></span><span>Nigeria Regulatory Shield</span>
          </div>
          <h2 className="font-headline-xl-mobile text-headline-xl-mobile text-on-surface tracking-tight mb-1">Welcome Back</h2>
          <p className="font-body-md text-body-md text-on-surface-variant max-w-[340px]">Sign in to access your scanned products, verification logs, and community counterfeit reports.</p>
        </div>

        <div className="relative bg-surface-container-lowest rounded-3xl p-5 shadow-sm space-y-5">
          <div className="p-1 rounded-2xl bg-surface-container-low flex items-center gap-1">
            <button type="button" onClick={()=>setMethod('email')} className={`flex-1 py-2.5 rounded-xl font-label-lg text-label-lg font-semibold transition-all duration-200 flex items-center justify-center gap-1.5 ${method==='email'?'bg-surface-container-lowest text-primary shadow-sm':'text-on-surface-variant hover:text-on-surface'}`}>
              <span className="material-symbols-outlined text-[18px]">mail</span><span>Email</span>
            </button>
            <button type="button" onClick={()=>setMethod('phone')} className={`flex-1 py-2.5 rounded-xl font-label-lg text-label-lg font-semibold transition-all duration-200 flex items-center justify-center gap-1.5 ${method==='phone'?'bg-surface-container-lowest text-primary shadow-sm':'text-on-surface-variant hover:text-on-surface'}`}>
              <span className="material-symbols-outlined text-[18px]">smartphone</span><span>Phone</span>
            </button>
          </div>

          <form className="space-y-3.5" onSubmit={submit}>
            {method === 'email' ? (
              <div className="space-y-1.5">
                <label className="block font-label-md text-label-md text-on-surface-variant font-medium">Email Address</label>
                <div className="relative flex items-center rounded-2xl bg-surface-container-low focus-within:bg-surface-container-lowest focus-within:ring-2 focus-within:ring-primary-container transition-all">
                  <span className="pl-3.5 text-outline material-symbols-outlined text-[20px]">mail</span>
                  <input value={email} onChange={e=>setEmail(e.target.value)} className="w-full bg-transparent px-3 py-3.5 font-body-lg text-body-lg text-on-surface placeholder:text-outline outline-none" placeholder="amina.adebayo@gmail.com" type="email" autoComplete="email" />
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="block font-label-md text-label-md text-on-surface-variant font-medium">Mobile Number</label>
                <div className="relative flex items-center rounded-2xl bg-surface-container-low focus-within:bg-surface-container-lowest focus-within:ring-2 focus-within:ring-primary-container transition-all">
                  <div className="flex items-center gap-1.5 pl-3.5 pr-2.5 py-3.5 text-on-surface select-none">
                    <div className="w-6 h-4 rounded overflow-hidden flex shadow-xs shrink-0">
                      <span className="w-1/3 h-full bg-[#008751]"></span><span className="w-1/3 h-full bg-white"></span><span className="w-1/3 h-full bg-[#008751]"></span>
                    </div>
                    <span className="font-label-lg text-label-lg font-bold text-on-surface">+234</span>
                  </div>
                  <div className="w-px h-6 bg-outline-variant/60 my-auto"></div>
                  <input value={phone} onChange={e=>setPhone(e.target.value.replace(/\D/g,'').slice(0,10))} className="w-full bg-transparent px-3 py-3.5 font-body-lg text-body-lg text-on-surface placeholder:text-outline outline-none" inputMode="numeric" placeholder="801 234 5678" autoComplete="tel" />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block font-label-md text-label-md text-on-surface-variant font-medium">Password</label>
                <button type="button" className="font-label-md text-label-md text-primary font-semibold hover:underline">Forgot Password?</button>
              </div>
              <div className="relative flex items-center rounded-2xl bg-surface-container-low focus-within:bg-surface-container-lowest focus-within:ring-2 focus-within:ring-primary-container transition-all">
                <span className="pl-3.5 text-outline material-symbols-outlined text-[20px]">lock</span>
                <input value={pass} onChange={e=>setPass(e.target.value)} type="password" className="w-full bg-transparent px-3 py-3.5 font-body-lg text-body-lg text-on-surface placeholder:text-outline outline-none" placeholder="Enter your secure password" autoComplete="current-password" />
              </div>
            </div>

            {err && <div className="bg-error-container text-on-error-container px-3 py-2 rounded-xl flex items-center gap-2"><span className="material-symbols-outlined text-[18px]">error</span><span className="font-body-sm text-body-sm">{err}</span></div>}

            <div className="pt-2">
              <button type="submit" disabled={load} className="w-full py-4 px-6 rounded-2xl bg-primary-container hover:bg-primary active:scale-[0.98] text-on-primary font-headline-sm text-headline-sm shadow-md flex items-center justify-center gap-2 transition-all disabled:opacity-70">
                {load ? <><span className="material-symbols-outlined text-[20px] animate-spin">progress_activity</span><span>Signing in...</span></> : <><span>Sign In</span><span className="material-symbols-outlined text-[20px]">arrow_forward</span></>}
              </button>
            </div>
          </form>
        </div>

        <div className="mt-6 text-center">
          <p className="font-body-md text-body-md text-on-surface-variant">Don't have an account? <button type="button" onClick={onGoSignUp} className="font-label-lg text-label-lg text-primary font-bold hover:underline ml-1">Sign Up</button></p>
        </div>

        <div className="mt-6 mx-auto max-w-[360px] p-3 rounded-2xl bg-surface-container-low flex items-start gap-2.5">
          <span className="material-symbols-outlined text-[18px] text-secondary shrink-0 mt-0.5" style={{fontVariationSettings: "'FILL' 1"}}>gpp_good</span>
          <p className="font-label-sm text-label-sm text-on-surface-variant leading-relaxed">End-to-end encrypted with NDPR (Nigeria Data Protection Regulation) compliance. Your verification records remain private and secure.</p>
        </div>
      </div>
    </div>
  );
};

const SignUpScreen: React.FC<{ onSignUp: () => void; onGoSignIn: () => void; onBack: () => void }> = ({ onSignUp, onGoSignIn, onBack }) => {
  const [role, setRole] = useState<UserRole>('consumer');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [state, setState] = useState('');
  const [pass, setPass] = useState('');
  const [confPass, setConfPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [alerts, setAlerts] = useState(true);
  const [terms, setTerms] = useState(false);
  const [load, setLoad] = useState(false);
  const [err, setErr] = useState('');
  const [success, setSuccess] = useState(false);

  const validPass = pass.length >= 8 && /\d/.test(pass) && /[!@#$%^&*]/.test(pass);
  const matchPass = pass === confPass && confPass.length > 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (!name.trim()) return setErr('Name required');
    if (phone.length < 10) return setErr('Valid phone required');
    if (!email.includes('@')) return setErr('Valid email required');
    if (!state) return setErr('Select state');
    if (!validPass) return setErr('Weak password');
    if (!matchPass) return setErr('Passwords do not match');
    if (!terms) return setErr('Accept terms');

    setLoad(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email, password: pass,
        phone: phone.startsWith('+234') ? phone : `+234${phone}`,
        options: { data: { full_name: name, phone, state, role } }
      });
      if (error) throw error;
      if (data.user) {
        await updateProfile(data.user.id, {
          full_name: name,
          phone: phone.startsWith('+234') ? phone : `+234${phone}`,
          email, state, role,
          recall_alerts_enabled: alerts
        });
        setSuccess(true);
        setTimeout(onSignUp, 2000);
      }
    } catch (e: any) { setErr(e.message || 'Signup failed'); } finally { setLoad(false); }
  };

  if (success) return (
    <div className="min-h-screen bg-surface flex flex-col items-center justify-center px-6">
      <div className="w-20 h-20 rounded-full bg-secondary-container flex items-center justify-center mb-4 animate-pulse">
        <span className="material-symbols-outlined text-[40px] text-secondary" style={{fontVariationSettings: "'FILL' 1"}}>check_circle</span>
      </div>
      <h2 className="font-headline-lg text-headline-lg text-on-surface font-bold mb-2">Account Created!</h2>
      <p className="font-body-md text-body-md text-on-surface-variant text-center max-w-[300px]">Welcome to ConfirmAm, <strong>{name}</strong>! Redirecting you to your profile...</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-surface p-5 flex flex-col relative">
      <header className="fixed top-0 w-full z-50 pt-safe bg-surface/80 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
        <div className="h-16 px-space-md max-w-[480px] mx-auto flex items-center justify-between">
          <div className="flex items-center gap-space-xs">
            <button onClick={onBack} className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors active:scale-95"><ArrowLeft className="w-6 h-6" /></button>
            <h1 className="font-headline-sm text-headline-sm text-on-surface truncate">Sign Up</h1>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label-sm text-label-sm uppercase font-bold tracking-wider">Secure</span>
        </div>
      </header>

      <div className="flex flex-col w-full pb-8 pt-16">
        <div className="flex flex-col items-center text-center mt-2 mb-6">
          <div className="relative w-16 h-16 rounded-full bg-primary-fixed flex items-center justify-center mb-4 shadow-sm">
            <span className="material-symbols-outlined text-primary text-[32px]" style={{fontVariationSettings: "'FILL' 1"}}>verified_user</span>
            <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-secondary text-on-secondary flex items-center justify-center text-[14px] shadow-sm">
              <span className="material-symbols-outlined text-[14px]">shield</span>
            </span>
          </div>
          <h2 className="font-headline-xl-mobile text-headline-xl-mobile text-on-surface tracking-tight mb-2">Create your account</h2>
          <p className="font-body-md text-body-md text-on-surface-variant max-w-[340px]">Protect yourself and your family against counterfeit drugs and consumer goods.</p>
        </div>

        <div className="bg-surface-container-lowest rounded-3xl p-1.5 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)] flex gap-1 mb-5">
          <button type="button" onClick={()=>setRole('consumer')} className={`flex-1 py-3 px-3 rounded-2xl flex items-center justify-center gap-2 transition-all duration-200 ${role==='consumer'?'bg-primary-container text-on-primary shadow-sm':'bg-transparent text-on-surface-variant hover:bg-surface-container-low'}`}>
            <span className="material-symbols-outlined text-[18px]">person</span><span className="font-label-lg text-label-lg font-bold">Individual</span>
          </button>
          <button type="button" onClick={()=>setRole('merchant')} className={`flex-1 py-3 px-3 rounded-2xl flex items-center justify-center gap-2 transition-all duration-200 ${role==='merchant'?'bg-primary-container text-on-primary shadow-sm':'bg-transparent text-on-surface-variant hover:bg-surface-container-low'}`}>
            <span className="material-symbols-outlined text-[18px]">local_pharmacy</span><span className="font-label-lg text-label-lg font-bold">Pharmacist</span>
          </button>
        </div>

        <form className="flex flex-col gap-4" onSubmit={submit}>
          <div className="bg-surface-container-lowest rounded-3xl p-4 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)]">
            <label className="block font-label-md text-label-md text-on-surface-variant mb-1 ml-1 font-bold">Full Legal Name</label>
            <div className="flex items-center gap-3 bg-surface-container-low rounded-2xl px-3.5 py-3 transition-colors focus-within:bg-surface-container-lowest focus-within:ring-2 focus-within:ring-primary-container">
              <span className="material-symbols-outlined text-outline text-[20px]">badge</span>
              <input value={name} onChange={e=>setName(e.target.value)} className="w-full bg-transparent font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none" placeholder="e.g. Chinedu Adebayo" required autoComplete="name" />
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-3xl p-4 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)]">
            <div className="flex items-center justify-between mb-1 ml-1">
              <label className="font-label-md text-label-md text-on-surface-variant font-bold">Mobile Phone</label>
              <span className="font-label-sm text-label-sm text-secondary font-bold flex items-center gap-0.5"><span className="material-symbols-outlined text-[12px]">security</span>OTP Verified</span>
            </div>
            <div className="flex items-center gap-2 bg-surface-container-low rounded-2xl px-3.5 py-2.5 transition-colors focus-within:bg-surface-container-lowest focus-within:ring-2 focus-within:ring-primary-container">
              <div className="flex items-center gap-1.5 pr-2 border-r border-outline-variant/30 text-on-surface select-none"><span className="text-base leading-none">🇳🇬</span><span className="font-label-lg text-label-lg font-bold text-on-surface">+234</span></div>
              <input value={phone} onChange={e=>setPhone(e.target.value.replace(/\D/g,'').slice(0,10))} className="w-full bg-transparent font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none tracking-wide" maxLength={12} placeholder="803 123 4567" required type="tel" autoComplete="tel" />
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-3xl p-4 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)]">
            <label className="block font-label-md text-label-md text-on-surface-variant mb-1 ml-1 font-bold">Email Address</label>
            <div className="flex items-center gap-3 bg-surface-container-low rounded-2xl px-3.5 py-3 transition-colors focus-within:bg-surface-container-lowest focus-within:ring-2 focus-within:ring-primary-container">
              <span className="material-symbols-outlined text-outline text-[20px]">mail</span>
              <input value={email} onChange={e=>setEmail(e.target.value)} className="w-full bg-transparent font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none" placeholder="chinedu@example.com" required type="email" autoComplete="email" />
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-3xl p-4 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)]">
            <div className="flex items-center justify-between mb-1 ml-1">
              <label className="font-label-md text-label-md text-on-surface-variant font-bold">State of Residence</label>
              <span className="font-label-sm text-label-sm text-primary font-bold">Localizes Alerts</span>
            </div>
            <div className="relative bg-surface-container-low rounded-2xl px-3.5 py-3 transition-colors focus-within:bg-surface-container-lowest focus-within:ring-2 focus-within:ring-primary-container">
              <div className="flex items-center gap-3">
                <span className="material-symbols-outlined text-outline text-[20px]">location_on</span>
                <select value={state} onChange={e=>setState(e.target.value)} className="w-full bg-transparent font-body-md text-body-md text-on-surface focus:outline-none appearance-none cursor-pointer" required autoComplete="address-level1">
                  <option value="" disabled>Select your primary state...</option>
                  <option value="Lagos">Lagos State</option><option value="Abuja">Abuja FCT</option><option value="Kano">Kano State</option>
                  <option value="Rivers">Rivers State</option><option value="Oyo">Oyo State</option><option value="Anambra">Anambra State</option>
                  <option value="Kaduna">Kaduna State</option><option value="Delta">Delta State</option><option value="Enugu">Enugu State</option><option value="Edo">Edo State</option>
                </select>
                <span className="material-symbols-outlined text-outline pointer-events-none text-[20px]">expand_more</span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-3xl p-4 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)]">
            <label className="block font-label-md text-label-md text-on-surface-variant mb-1 ml-1 font-bold">Create Security Password</label>
            <div className="flex items-center gap-3 bg-surface-container-low rounded-2xl px-3.5 py-3 transition-colors focus-within:bg-surface-container-lowest focus-within:ring-2 focus-within:ring-primary-container mb-3">
              <span className="material-symbols-outlined text-outline text-[20px]">lock</span>
              <input value={pass} onChange={e=>setPass(e.target.value)} type={showPass?'text':'password'} className="w-full bg-transparent font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none" placeholder="••••••••••••" required autoComplete="new-password" />
              <button type="button" onClick={()=>setShowPass(!showPass)} className="text-outline hover:text-on-surface"><span className="material-symbols-outlined text-[20px]">{showPass?'visibility_off':'visibility'}</span></button>
            </div>
            
            <label className="block font-label-md text-label-md text-on-surface-variant mb-1 ml-1 font-bold">Confirm Password</label>
            <div className={`flex items-center gap-3 bg-surface-container-low rounded-2xl px-3.5 py-3 transition-colors focus-within:bg-surface-container-lowest focus-within:ring-2 ${matchPass?'focus-within:ring-secondary':'focus-within:ring-primary-container'}`}>
              <span className="material-symbols-outlined text-outline text-[20px]">lock</span>
              <input value={confPass} onChange={e=>setConfPass(e.target.value)} type={showPass?'text':'password'} className="w-full bg-transparent font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none" placeholder="Re-enter password" required autoComplete="new-password" />
              {matchPass && <span className="material-symbols-outlined text-secondary text-[20px]">check_circle</span>}
            </div>

            <div className="flex flex-col gap-1.5 pt-3 border-t border-surface-container-high mt-3">
              <div className={`flex items-center gap-2 ${pass.length>=8?'text-secondary':'text-on-surface-variant'}`}><span className="material-symbols-outlined text-[16px]">{pass.length>=8?'check_circle':'radio_button_unchecked'}</span><span className="font-body-sm">At least 8 characters long</span></div>
              <div className={`flex items-center gap-2 /\d/.test(pass)?'text-secondary':'text-on-surface-variant'}`}><span className="material-symbols-outlined text-[16px]">{/\d/.test(pass)?'check_circle':'radio_button_unchecked'}</span><span className="font-body-sm">Contains at least 1 numeric digit (0-9)</span></div>
              <div className={`flex items-center gap-2 /[!@#$%^&*]/.test(pass)?'text-secondary':'text-on-surface-variant'}`}><span className="material-symbols-outlined text-[16px]">{/[!@#$%^&*]/.test(pass)?'check_circle':'radio_button_unchecked'}</span><span className="font-body-sm">Contains 1 special character (!@#$%^&*)</span></div>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-3xl p-4 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06)] flex items-center justify-between gap-3 cursor-pointer" onClick={()=>setAlerts(!alerts)}>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center flex-shrink-0 mt-0.5"><span className="material-symbols-outlined text-[20px]">notifications_active</span></div>
              <div className="flex flex-col"><span className="font-label-lg text-label-lg font-bold text-on-surface">Instant Recall Alerts</span><span className="font-body-sm text-body-sm text-on-surface-variant">Free SMS when fake batches hit your state.</span></div>
            </div>
            <div className={`w-12 h-7 rounded-full p-1 transition-colors duration-200 flex items-center flex-shrink-0 ${alerts?'bg-primary-container':'bg-surface-container-highest'}`}>
              <div className={`w-5 h-5 bg-on-primary rounded-full shadow-md transform transition-transform duration-200 ${alerts?'translate-x-5':'translate-x-0'}`}></div>
            </div>
          </div>

          <div className="flex items-start gap-2 px-2">
            <input type="checkbox" checked={terms} onChange={e=>setTerms(e.target.checked)} className="mt-1 w-5 h-5 rounded border-surface-container-high bg-surface-container-low text-primary focus:ring-primary" />
            <label className="font-body-sm text-body-sm text-on-surface-variant">I agree to the <button type="button" onClick={()=>onOpenLegal('terms')} className="text-primary font-bold underline">Terms of Service</button> and <button type="button" onClick={()=>onOpenLegal('privacy')} className="text-primary font-bold underline">Privacy Policy</button>. I confirm adherence to NDPR standards.</label>
          </div>

          {err && <div className="bg-error-container text-on-error-container px-3 py-2 rounded-xl flex items-center gap-2"><span className="material-symbols-outlined text-[18px]">error</span><span className="font-body-sm text-body-sm">{err}</span></div>}

          <button type="submit" disabled={load} className="w-full py-4 px-6 rounded-2xl bg-primary-container text-on-primary shadow-[0_4px_14px_rgba(88,53,176,0.35)] flex items-center justify-center gap-2 hover:bg-primary active:scale-[0.98] transition-all disabled:opacity-70">
            {load ? <><span className="material-symbols-outlined text-[20px] animate-spin">progress_activity</span><span>Creating account...</span></> : <><span className="font-headline-sm font-bold">Create Account</span><span className="material-symbols-outlined text-[20px]">arrow_forward</span></>}
          </button>
        </form>

        <div className="mt-6 text-center">
          <p className="font-body-md text-body-md text-on-surface-variant">Already have an account? <button type="button" onClick={onGoSignIn} className="font-headline-sm text-headline-sm text-primary font-bold ml-1 hover:underline">Sign In</button></p>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// BOTTOM NAVIGATION
// ============================================================================

const BottomNav: React.FC<{ active: string; onNav: (p: string) => void }> = ({ active, onNav }) => (
  <nav className="fixed bottom-0 w-full z-50 pb-safe bg-surface/85 backdrop-blur-xl shadow-[0_-4px_20px_rgba(88,53,176,0.06)]">
    <div className="max-w-[480px] mx-auto h-20 px-space-xs flex items-center justify-around">
      {[
        {p:'verify',l:'Verify',i:Shield},
        {p:'history',l:'History',i:History},
        {p:'report',l:'Report',i:Megaphone},
        {p:'directory',l:'Directory',i:BookOpen},
        {p:'account',l:'Account',i:Keyboard}
      ].map(it => (
        <button key={it.p} onClick={()=>onNav(it.p)} className={`flex flex-col items-center justify-center min-w-[60px] h-14 rounded-2xl transition-colors ${active===it.p?'text-primary font-semibold':'text-on-surface-variant hover:text-on-surface'}`}>
          <it.i className="w-6 h-6" /><span className="font-label-md text-label-md mt-0.5">{it.l}</span>
        </button>
      ))}
    </div>
  </nav>
);

// ============================================================================
// MAIN APP
// ============================================================================

function App() {
  const [screen, setScreen] = useState<AppScreen>('signin'); // Default to signin
  const [res, setRes] = useState<VerificationResult | null>(null);
  const [stage, setStage] = useState<ProcessingStage>('analyzing');
  const [src, setSrc] = useState('');
  const [err, setErr] = useState('');
  const [legal, setLegal] = useState<LegalType | null>(null);
  
  // Use the auth hook
  const { user, loading, signOut, updateUser } = useAuth();

  const nav = useCallback((s: AppScreen) => { 
    setScreen(s); 
    setErr(''); 
    if(s==='home') { setRes(null); setStage('analyzing'); } 
  }, []);
  
  const saveHist = async (r: VerificationResult, i: VerificationInput) => {
    if (!user?.id) {
      // Save to localStorage as fallback for unauthenticated users
      const v = i.nafdacNumber || i.barcode || '';
      const t = i.nafdacNumber ? 'nafdac' : 'barcode';
      const local = { 
        id: Date.now().toString(), 
        input: v, 
        input_type: t, 
        product_name: r.productName||'Unknown', 
        status: r.overallStatus, 
        confidence: Math.round(r.overallConfidence), 
        created_at: new Date().toISOString() 
      };
      try { 
        const ex = localStorage.getItem('confirmam_history'); 
        const list = ex ? JSON.parse(ex) : []; 
        localStorage.setItem('confirmam_history', JSON.stringify([local, ...list].slice(0, 50))); 
      } catch {}
      return;
    }

    // Save to Supabase for authenticated users
    const v = i.nafdacNumber || i.barcode || '';
    const t = i.nafdacNumber ? 'nafdac' : 'barcode';
    
    try { 
      await saveVerification(user.id, { 
        input: v, 
        input_type: t, 
        product_name: r.productName||'Unknown', 
        status: r.overallStatus, 
        confidence: Math.round(r.overallConfidence) 
      }); 
    } catch {}
  };

  const runVer = useCallback(async (input: VerificationInput, from: AppScreen = 'home') => {
    setScreen('processing'); 
    setStage('analyzing'); 
    setErr('');
    try {
      setStage('extracting'); 
      setSrc('Initializing...'); 
      await new Promise(r=>setTimeout(r,300));
      setStage('verifying'); 
      const r = await runMultiSourceVerification(input, (_,s)=>setSrc(s));
      setStage('completing'); 
      await new Promise(r=>setTimeout(r,400)); 
      setRes(r); 
      await saveHist(r, input); 
      setScreen('results');
    } catch (e) { 
      setErr(e instanceof Error?e.message:'Failed'); 
      setScreen(from); 
    }
  }, [user]);

  const handleSnap = useCallback(async (img: string) => {
    setScreen('processing'); 
    setStage('analyzing'); 
    setErr('');
    try {
      setStage('extracting'); 
      setSrc('Extracting...'); 
      const ocr = await extractFromImage(img);
      const inp: VerificationInput = {};
      if (ocr.nafdacNumber) inp.nafdacNumber = ocr.nafdacNumber; 
      if (ocr.barcode) inp.barcode = ocr.barcode;
      if (ocr.batchNumber) inp.batchNumber = ocr.batchNumber; 
      if (ocr.expiryDate) inp.expiryDate = ocr.expiryDate;
      if (!inp.nafdacNumber && !inp.barcode && !inp.batchNumber) { 
        setErr('No code detected. Try manual entry.'); 
        setScreen('home'); 
        return; 
      }
      setStage('verifying'); 
      setSrc('Verifying...'); 
      const r = await runMultiSourceVerification(inp, (_,s)=>setSrc(s));
      setStage('completing'); 
      await new Promise(r=>setTimeout(r,400)); 
      setRes(r); 
      await saveHist(r, inp); 
      setScreen('results');
    } catch (e) { 
      setErr(e instanceof Error?e.message:'Failed'); 
      setScreen('home'); 
    }
  }, [user]);

  const handleSignOut = async () => { 
    await signOut(); 
    setScreen('signin'); 
  };

  const bottomNav = (p: string) => { 
    if(p==='verify') setScreen('home'); 
    else if(p==='history') setScreen('history'); 
    else if(p==='report') setScreen('report'); 
    else if(p==='account') setScreen('profile'); 
    else setScreen('home'); 
  };

  // Show loading spinner while checking auth
  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-primary-container flex items-center justify-center">
            <Shield className="w-8 h-8 text-on-primary" />
          </div>
          <div className="w-12 h-12 border-4 border-primary/30 border-t-primary rounded-full animate-spin"></div>
          <p className="font-label-lg text-label-lg text-on-surface-variant">Loading ConfirmAm...</p>
        </div>
      </div>
    );
  }

  // If no user, only show auth screens
  if (!user) {
    return (
      <div className="relative min-h-screen w-full bg-surface font-sans">
        {err && (
          <div className="fixed top-4 left-4 right-4 z-50 max-w-md mx-auto animate-slide-down">
            <div className="bg-red-600 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-3">
              <span className="text-sm flex-1">{err}</span>
              <button onClick={()=>setErr('')} className="text-white/80">✕</button>
            </div>
          </div>
        )}
        
        {screen === 'signin' && (
          <SignInScreen 
            onSignIn={() => {}} // Auth state change handled by useAuth hook
            onGoSignUp={() => setScreen('signup')} 
            onBack={() => setScreen('signin')} 
          />
        )}
        {screen === 'signup' && (
          <SignUpScreen 
            onSignUp={() => {}} // Auth state change handled by useAuth hook
            onGoSignIn={() => setScreen('signin')} 
            onBack={() => setScreen('signin')} 
            onOpenLegal={setLegal}
          />
        )}
        
        <CookieBanner />
        {legal && <LegalModal type={legal} onClose={() => setLegal(null)} />}
      </div>
    );
  }

  // User is authenticated - show full app
  const showHead = screen === 'home';
  const showNav = screen === 'home' || screen === 'report' || screen === 'history' || screen === 'profile';
  const activeNav = screen === 'report' ? 'report' : screen === 'history' ? 'history' : screen === 'profile' ? 'account' : 'verify';

  return (
    <div className="relative min-h-screen w-full bg-surface font-sans">
      {err && (
        <div className="fixed top-4 left-4 right-4 z-50 max-w-md mx-auto animate-slide-down">
          <div className="bg-red-600 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-3">
            <span className="text-sm flex-1">{err}</span>
            <button onClick={()=>setErr('')} className="text-white/80">✕</button>
          </div>
        </div>
      )}
      
      {showHead && (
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
            <button onClick={() => setScreen('profile')} className="w-9 h-9 rounded-full bg-primary-fixed flex items-center justify-center text-on-primary-fixed hover:bg-primary-fixed-dim transition-colors active:scale-95 shadow-sm">
              <span className="material-symbols-outlined text-[20px]">person</span>
            </button>
          </div>
        </header>
      )}

      <main className={`flex-1 flex flex-col relative w-full max-w-[480px] mx-auto ${showHead ? 'pt-16 pb-24 bg-surface px-space-md' : screen==='report'||screen==='history'||screen==='profile' ? 'bg-surface' : ''}`}>
        {screen === 'home' && <HomeHub onNavigate={nav} onVerify={runVer} onOpenLegal={setLegal} />}
        {screen === 'camera' && <CameraCapture onCapture={handleSnap} onBack={() => nav('home')} />}
        {screen === 'manual' && <ManualCheck onSubmit={(n) => runVer({ nafdacNumber: n }, 'manual')} onBack={() => nav('home')} />}
        {screen === 'barcode' && <BarcodeEntry onSubmit={(b) => runVer({ barcode: b }, 'barcode')} onBack={() => nav('home')} />}
        {screen === 'processing' && <ProcessingScreen stage={stage} source={src} />}
        {screen === 'results' && res && <ResultsDashboard result={res} onNav={nav} onRescan={() => { setRes(null); nav('home'); }} />}
        {screen === 'report' && <ReportScreen onBack={() => nav('home')} />}
        {screen === 'history' && <HistoryScreen onVerify={runVer} />}
        {screen === 'profile' && <ProfileScreen user={user} onUpdate={updateUser} onSignOut={handleSignOut} onNav={nav} onOpenLegal={setLegal} />}
      </main>

      {showNav && <BottomNav active={activeNav} onNav={bottomNav} />}
      <CookieBanner />
      {legal && <LegalModal type={legal} onClose={() => setLegal(null)} />}
    </div>
  );
}

export default App;
