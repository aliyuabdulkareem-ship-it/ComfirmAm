import React, { useRef, useState, useCallback, useEffect } from 'react';
import { Camera, Keyboard, Shield, AlertTriangle, CheckCircle, X, RefreshCw, ArrowLeft, Scan, FileSearch, Database, Phone, Search, AlertCircle, BookOpen, History, Megaphone } from 'lucide-react';
import { runMultiSourceVerification, validateNafdacFormat, VerificationResult, VerificationInput, SourceResult } from './services/verificationEngine';
import { extractFromImage } from './services/ocrService';
import { supabase, getProfile, updateProfile, saveVerification, getHistory } from './lib/supabase';

type AppScreen = 'home' | 'camera' | 'processing' | 'results' | 'manual' | 'barcode' | 'report' | 'history' | 'signin' | 'signup' | 'profile';
type ProcessingStage = 'analyzing' | 'extracting' | 'verifying' | 'completing';
type UserRole = 'consumer' | 'merchant';
type LegalType = 'privacy' | 'terms' | 'refund' | 'cookie' | 'about';

interface UserProfile {
  id?: string; fullName: string; phone: string; email: string; state: string;
  role: UserRole; scansVerified: number; fakesCaught: number;
  recallAlertsEnabled: boolean; biometricEnabled: boolean;
}

// ============================================================================
// LOGO COMPONENT (with inline SVG fallback for ConfirmAm)
// ============================================================================
const ConfirmAmSVG: React.FC<{ size: number; className?: string }> = ({ size, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="ConfirmAm Logo">
    <path d="M32 4L8 14v18c0 14.5 10.2 27.3 24 30 13.8-2.7 24-15.5 24-30V14L32 4z" fill="#401598" />
    <path d="M32 8L12 16.5v15.5c0 12.5 8.8 23.5 20 26 11.2-2.5 20-13.5 20-26V16.5L32 8z" fill="#5835b0" />
    <path d="M22 32l7 7 13-14" stroke="#6cf8bb" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    <text x="32" y="52" textAnchor="middle" fill="#ffffff" fontSize="8" fontWeight="bold" fontFamily="sans-serif">C</text>
  </svg>
);

const Logo: React.FC<{
  src: string;
  alt: string;
  size?: number;
  fallbackIcon?: string;
  className?: string;
}> = ({ src, alt, size = 24, fallbackIcon = 'verified_user', className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (alt === 'ConfirmAm' && failed) {
    return <ConfirmAmSVG size={size} className={className} />;
  }

  if (failed) {
    return (
      <span className={`material-symbols-outlined ${className}`} style={{ fontSize: size }} aria-label={alt}>
        {fallbackIcon}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`object-contain ${className}`}
      style={{ width: size, height: size }}
    />
  );
};

// Map verification source IDs → logo files
const SOURCE_LOGOS: Record<string, { src: string; fallback: string }> = {
  nafdac_greenbook:  { src: '/logos/nafdac.png',          fallback: 'health_and_safety' },
  apify_nafdac:      { src: '/logos/nafdac.png',          fallback: 'health_and_safety' },
  emdex:             { src: '/logos/nafdac.png',          fallback: 'medication' },
  open_food_facts:   { src: '/logos/openfoodfacts.png',   fallback: 'restaurant' },
  open_beauty_facts: { src: '/logos/openbeautyfacts.png', fallback: 'face' },
  upc_database:      { src: '/logos/upc.png',             fallback: 'barcode_reader' },
  go_upc:            { src: '/logos/gs1.png',             fallback: 'qr_code_scanner' },
  nafdac_format:     { src: '/logos/nafdac.png',          fallback: 'tag' },
};

// ============================================================================
// LEGAL & COMPLIANCE
// ============================================================================
const LegalContent: Record<string, { title: string; body: string }> = {
  terms: {
    title: 'Terms of Service',
    body: `Welcome to ConfirmAm. By using our app, you agree to these terms.\n\n1. SERVICE DESCRIPTION: ConfirmAm provides multi-source product verification using the NAFDAC Greenbook, Open Food Facts, and AI vision.\n\n2. ADVISORY ONLY: Verification results are advisory. ConfirmAm is not a medical authority. Always consult healthcare professionals and defer to official NAFDAC rulings.\n\n3. USER CONDUCT: You agree not to submit false counterfeit reports, abuse the OCR/AI systems, or reverse-engineer our API.\n\n4. COUNTERFEIT REPORTING: When you report a fake product, data is sent to our secure database and may be shared with NAFDAC's Investigation & Enforcement Directorate (IED). False reporting is a violation of Nigerian law.\n\n5. LIMITATION OF LIABILITY: ConfirmAm is provided "as is". We are not liable for health outcomes, financial losses, or damages resulting from the use or inability to use the app.\n\n6. INTELLECTUAL PROPERTY: All trademarks belong to their respective owners. We only scrape publicly available regulatory data.\n\n7. TERMINATION: We reserve the right to suspend accounts that violate these terms.`
  },
  privacy: {
    title: 'Privacy Policy (NDPR Compliant)',
    body: `ConfirmAm respects your privacy and complies with the Nigeria Data Protection Regulation (NDPR).\n\n1. DATA WE COLLECT:\n- Account Data: Name, email, phone number, and state.\n- Scan History: NAFDAC numbers, barcodes, and OCR results.\n- Location Data: Only collected when you explicitly use "Auto-Detect" for reporting.\n- Camera Access: Used strictly for on-device OCR. Images are not stored permanently.\n\n2. HOW WE USE DATA: To verify products, personalize recall alerts, and map counterfeit hotspots for NAFDAC IED.\n\n3. DATA STORAGE: All data is encrypted and stored securely via Supabase with strict Row Level Security (RLS).\n\n4. THIRD PARTIES: We use Open Food Facts, Nominatim (OpenStreetMap), and Google Gemini (AI). We do not sell your data.\n\n5. YOUR RIGHTS: You can permanently delete your account and all associated data at any time via Profile > Delete Account.`
  },
  refund: { title: 'Refund Policy', body: 'ConfirmAm is a 100% free public service for Nigerian consumers. We do not charge fees. Therefore, no refunds are applicable.' },
  cookie: { title: 'Cookie Policy', body: 'We use strictly essential local storage to maintain your login session and save offline history. We DO NOT use tracking or advertising cookies.' },
  about: { title: 'About ConfirmAm', body: 'ConfirmAm is a civic-tech initiative built to protect Nigerian consumers from the counterfeit drug and FMCG market. We bridge the gap between consumers and the NAFDAC Greenbook.' },
};

const LegalModal: React.FC<{ type: LegalType; onClose: () => void; onAccept?: () => void }> = ({ type, onClose, onAccept }) => {
  const c = LegalContent[type] || LegalContent.about;
  const isAcceptable = (type === 'terms' || type === 'privacy') && onAccept;

  return (
    <div className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl max-h-[85vh] flex flex-col">
        <h2 className="text-xl font-bold text-[#401598] mb-3">{c.title}</h2>
        <div className="flex-1 overflow-y-auto pr-2 mb-4 text-sm text-gray-700 leading-relaxed whitespace-pre-line">{c.body}</div>
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 h-12 rounded-2xl bg-gray-100 text-gray-700 font-bold active:scale-95">Close</button>
          {isAcceptable && (
            <button onClick={onAccept} className="flex-1 h-12 rounded-2xl bg-[#401598] text-white font-bold active:scale-95 shadow-lg">I Accept & Agree</button>
          )}
        </div>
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
    <div className="fixed bottom-24 left-4 right-4 z-[90] bg-[#2e3134] text-white p-4 rounded-2xl shadow-xl flex flex-col gap-3">
      <p className="text-sm">We use essential cookies to keep you logged in. No tracking cookies.</p>
      <div className="flex gap-2">
        <button onClick={accept} className="flex-1 h-10 rounded-xl bg-[#401598] font-bold">Accept</button>
        <button onClick={accept} className="flex-1 h-10 rounded-xl bg-gray-700 font-bold">Decline</button>
      </div>
    </div>
  );
};

const FooterLinks: React.FC<{ onOpen: (t: LegalType, onAccept?: () => void) => void }> = ({ onOpen }) => (
  <div className="mt-8 pt-4 border-t border-gray-200 flex flex-wrap justify-center gap-4 text-gray-500 pb-8">
    <button onClick={() => onOpen('privacy')} className="text-xs font-bold uppercase hover:text-[#401598]">Privacy</button>
    <button onClick={() => onOpen('terms')} className="text-xs font-bold uppercase hover:text-[#401598]">Terms</button>
    <button onClick={() => onOpen('refund')} className="text-xs font-bold uppercase hover:text-[#401598]">Refunds</button>
    <button onClick={() => onOpen('cookie')} className="text-xs font-bold uppercase hover:text-[#401598]">Cookies</button>
    <button onClick={() => onOpen('about')} className="text-xs font-bold uppercase hover:text-[#401598]">About</button>
  </div>
);

// ============================================================================
// HOME HUB (with Featured NAFDAC + Auto-scrolling Source Logos)
// ============================================================================
const HomeHub: React.FC<{ onNav: (s: AppScreen) => void; onVerify: (i: VerificationInput) => void; onOpenLegal: (t: LegalType, onAccept?: () => void) => void }> = ({ onNav, onVerify, onOpenLegal }) => {
  const [input, setInput] = useState('');

  // Inject marquee animation CSS once
  useEffect(() => {
    const styleId = 'confirmam-marquee-styles';
    if (document.getElementById(styleId)) return;
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      @keyframes marquee-scroll {
        0% { transform: translateX(0); }
        100% { transform: translateX(-50%); }
      }
      .marquee-track {
        animation: marquee-scroll 25s linear infinite;
      }
      .marquee-track:hover {
        animation-play-state: paused;
      }
      @media (prefers-reduced-motion: reduce) {
        .marquee-track { animation: none; }
      }
    `;
    document.head.appendChild(style);
    return () => {
      const el = document.getElementById(styleId);
      if (el) el.remove();
    };
  }, []);

  const handleVerify = () => {
    const v = input.trim().toUpperCase(); if (!v) return;
    const isB = /^\d{8,14}$/.test(v);
    onVerify(isB ? { barcode: v } : { nafdacNumber: v.includes('-') ? v : `${v.slice(0,2)}-${v.slice(2)}` });
  };

  // Secondary sources for the scrolling marquee
  const scrollingSources = [
    { src: '/logos/openfoodfacts.png',   name: 'Open Food Facts',   fallback: 'restaurant' },
    { src: '/logos/openbeautyfacts.png', name: 'Open Beauty Facts', fallback: 'face' },
    { src: '/logos/gs1.png',             name: 'GS1 Global',        fallback: 'qr_code_scanner' },
    { src: '/logos/upc.png',             name: 'UPC Database',      fallback: 'barcode_reader' },
    { src: '/logos/nafdac.png',          name: 'EMDEX Pharma',      fallback: 'medication' },
  ];

  return (
    <div className="flex flex-col w-full gap-6 pb-6 pt-2">
      {/* Hero */}
      <section className="text-center px-1">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#6cf8bb]/30 text-[#006c49] mb-2 shadow-sm">
          <span className="w-2 h-2 rounded-full bg-[#006c49] animate-ping"></span>
          <span className="text-[10px] font-bold uppercase">Nigeria Regulatory Shield</span>
        </div>
        <h1 className="text-3xl font-extrabold text-gray-900 tracking-tight">Check before you buy or swallow.</h1>
        <p className="text-sm text-gray-500 mt-2">Instant verification cross-referencing 6 trusted registries.</p>
      </section>

      {/* Scanner Card */}
      <section className="bg-white rounded-3xl p-5 shadow-lg relative overflow-hidden">
        <button onClick={() => onNav('camera')} className="w-full flex items-center justify-between p-4 bg-[#401598] rounded-2xl text-white shadow-lg active:scale-[0.98] transition-all mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center"><Camera className="w-5 h-5" /></div>
            <div className="text-left">
              <span className="font-bold block">Live OCR & Barcode Scan</span>
              <span className="text-xs opacity-80">Point at carton or bottle</span>
            </div>
          </div>
          <span className="material-symbols-outlined">arrow_forward</span>
        </button>
        <div className="bg-gray-100 rounded-2xl p-3">
          <label className="text-xs font-bold text-gray-500 uppercase mb-1 block">Manual Reg. or Barcode</label>
          <div className="relative flex items-center">
            <input value={input} onChange={e => setInput(e.target.value.toUpperCase())} onKeyDown={e => e.key === 'Enter' && handleVerify()} placeholder="e.g. A40123 or 6156000100158" className="w-full bg-white text-gray-900 py-3 pl-4 pr-20 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-[#401598]" />
            <button onClick={handleVerify} disabled={!input.trim()} className="absolute right-1.5 px-4 py-2 bg-[#5835b0] text-white rounded-lg font-bold disabled:opacity-50">Verify</button>
          </div>
        </div>
      </section>

      {/* Sample Products */}
      <section className="grid grid-cols-2 gap-3">
        {[{c:'A4-0123',n:'Emzor Paracetamol'},{c:'01-2345',n:'Peak Milk'},{c:'A2-0789',n:'Eva Water'},{c:'6156000100158',n:'Indomie'}].map(p => (
          <button key={p.c} onClick={() => onVerify(/^\d+$/.test(p.c) ? {barcode:p.c} : {nafdacNumber:p.c})} className="bg-white p-3 rounded-2xl shadow text-left active:scale-95">
            <span className="text-xs font-bold text-[#006c49] bg-[#6cf8bb]/30 px-2 py-0.5 rounded-full">Sample</span>
            <p className="font-bold text-gray-900 mt-1 truncate">{p.n}</p>
            <p className="text-xs text-gray-500">{p.c}</p>
          </button>
        ))}
      </section>

      {/* ========================================================================
          TRUSTED SOURCES SECTION
          - Featured NAFDAC card (primary source)
          - Auto-scrolling marquee of other registries
          ======================================================================== */}
      <section className="bg-white rounded-3xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Trusted Registries</p>
            <h3 className="text-sm font-extrabold text-gray-900 mt-0.5">Verified Against 6 Sources</h3>
          </div>
          <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-[#6cf8bb]/30">
            <span className="w-1.5 h-1.5 rounded-full bg-[#006c49] animate-pulse"></span>
            <span className="text-[9px] font-bold text-[#006c49] uppercase">Live</span>
          </div>
        </div>

        {/* Featured NAFDAC Card (Primary Source) */}
        <div className="bg-gradient-to-br from-[#e8ddff]/40 to-white rounded-2xl p-4 flex items-center gap-4 border border-[#401598]/10 mb-4">
          <div className="w-14 h-14 rounded-xl bg-white flex items-center justify-center p-2 shadow-sm shrink-0">
            <Logo src="/logos/nafdac.png" alt="NAFDAC" size={40} fallbackIcon="health_and_safety" className="text-[#401598]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[9px] font-bold uppercase tracking-wider text-[#401598] bg-[#401598]/10 px-2 py-0.5 rounded-full">Primary Source</span>
            </div>
            <p className="font-bold text-gray-900 text-sm">NAFDAC Greenbook</p>
            <p className="text-xs text-gray-500">8,949 registered products</p>
          </div>
          <div className="w-10 h-10 rounded-full bg-[#6cf8bb]/30 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[#006c49] text-xl" style={{ fontVariationSettings: "'FILL' 1" }}>verified</span>
          </div>
        </div>

        {/* Auto-scrolling Marquee of Other Sources */}
        <div className="relative">
          {/* Left fade mask */}
          <div className="absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-white to-transparent z-10 pointer-events-none" />
          {/* Right fade mask */}
          <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-white to-transparent z-10 pointer-events-none" />

          <div className="marquee-track flex gap-4 w-max py-2">
            {/* First set of logos */}
            {scrollingSources.map((s, idx) => (
              <div key={`a-${idx}`} className="flex flex-col items-center gap-1.5 group">
                <div className="w-14 h-14 rounded-xl bg-gray-50 flex items-center justify-center p-2 group-hover:bg-[#e8ddff]/30 group-hover:scale-105 transition-all">
                  <Logo src={s.src} alt={s.name} size={40} fallbackIcon={s.fallback} className="text-[#401598]" />
                </div>
                <span className="text-[9px] font-bold text-gray-500 text-center max-w-[70px] leading-tight whitespace-nowrap">
                  {s.name}
                </span>
              </div>
            ))}
            {/* Duplicate set for seamless loop */}
            {scrollingSources.map((s, idx) => (
              <div key={`b-${idx}`} className="flex flex-col items-center gap-1.5 group">
                <div className="w-14 h-14 rounded-xl bg-gray-50 flex items-center justify-center p-2 group-hover:bg-[#e8ddff]/30 group-hover:scale-105 transition-all">
                  <Logo src={s.src} alt={s.name} size={40} fallbackIcon={s.fallback} className="text-[#401598]" />
                </div>
                <span className="text-[9px] font-bold text-gray-500 text-center max-w-[70px] leading-tight whitespace-nowrap">
                  {s.name}
                </span>
              </div>
            ))}
          </div>
        </div>

        <p className="text-[9px] text-gray-400 text-center mt-4 leading-relaxed">
          ConfirmAm is an independent tool and is not officially affiliated with or endorsed by any listed registry.
        </p>
      </section>

      <FooterLinks onOpen={onOpenLegal} />
    </div>
  );
};

// ============================================================================
// CAMERA CAPTURE
// ============================================================================
const CameraCapture: React.FC<{ onCapture: (img: string) => void; onBack: () => void }> = ({ onCapture, onBack }) => {
  const videoRef = useRef<HTMLVideoElement>(null); const canvasRef = useRef<HTMLCanvasElement>(null); const fileRef = useRef<HTMLInputElement>(null); const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null); const [loading, setLoading] = useState(true); const [img, setImg] = useState<string | null>(null); const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<'nafdac'|'barcode'|'ai'>('nafdac'); const [detected, setDetected] = useState(''); const [aiData, setAiData] = useState<any>(null); const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (!mounted) return; streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); setReady(true); setLoading(false); }
      } catch (e) { setError('Camera access denied.'); setLoading(false); }
    };
    init();
    return () => { mounted = false; streamRef.current?.getTracks().forEach(t => t.stop()); };
  }, []);

  const snap = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;
    const v = videoRef.current, c = canvasRef.current; c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')?.drawImage(v, 0, 0);
    const data = c.toDataURL('image/jpeg', 0.92);
    streamRef.current?.getTracks().forEach(t => t.stop());
    setImg(data); setReady(false); setDetected('Scanning...'); setAiData(null);
    
    try {
      const ocr = await extractFromImage(data);
      const found = ocr.nafdacNumber || ocr.barcode || ocr.batchNumber;
      setDetected(found || 'No code detected. Try manual entry.');
    } catch { setDetected('OCR failed.'); }

    if (mode === 'ai') {
      setAnalyzing(true);
      try {
        const res = await fetch('/api/verify-image', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({imageBase64: data}) });
        const json = await res.json();
        if (json.success) setAiData(json.analysis); else setDetected(prev => prev + ' (AI failed)');
      } catch { setDetected(prev => prev + ' (AI failed)'); } finally { setAnalyzing(false); }
    }
  }, [mode]);

  return (
    <div className="min-h-screen bg-black flex flex-col relative">
      <header className="fixed top-0 w-full z-50 pt-safe bg-black/80 backdrop-blur-xl p-4 flex items-center justify-between">
        <button onClick={onBack} className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center text-white"><ArrowLeft className="w-5 h-5" /></button>
        <h1 className="text-white font-bold">Smart Scanner</h1>
        <div className="w-10" />
      </header>

      <main className="flex-1 flex flex-col pt-20 pb-8 px-4 max-w-md mx-auto w-full gap-4">
        {!img && (
          <div className="flex justify-center gap-2 mb-2">
            {(['nafdac','barcode','ai'] as const).map(m => (
              <button key={m} onClick={() => setMode(m)} className={`px-4 py-2 rounded-full text-xs font-bold uppercase ${mode===m ? 'bg-[#401598] text-white' : 'bg-gray-800 text-gray-400'}`}>{m === 'ai' ? 'AI Vision' : m}</button>
            ))}
          </div>
        )}

        <div className="relative w-full aspect-[4/5] bg-gray-900 rounded-3xl overflow-hidden shadow-2xl border-2 border-gray-800">
          {!img ? (
            <>
              <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" style={{opacity: ready ? 1 : 0}} />
              {loading && <div className="absolute inset-0 flex items-center justify-center text-white">Starting camera...</div>}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-64 h-64 border-4 border-[#6cf8bb]/50 rounded-2xl relative">
                  <span className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-[#6cf8bb] rounded-tl-xl"></span>
                  <span className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-[#6cf8bb] rounded-tr-xl"></span>
                  <span className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-[#6cf8bb] rounded-bl-xl"></span>
                  <span className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-[#6cf8bb] rounded-br-xl"></span>
                </div>
              </div>
            </>
          ) : (
            <>
              <img src={img} alt="Captured" className="absolute inset-0 w-full h-full object-contain bg-black" />
              <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/80 pointer-events-none"></div>
              
              <div className="absolute top-4 left-4 right-4 bg-black/80 backdrop-blur-md rounded-2xl p-4 border border-[#401598]">
                <div className="flex items-center gap-2 mb-1">
                  <CheckCircle className="w-5 h-5 text-[#6cf8bb]" />
                  <span className="text-white font-bold text-sm">Scan Result</span>
                </div>
                <p className="text-[#6cf8bb] font-mono font-bold text-lg break-all">{detected}</p>
                {analyzing && <p className="text-gray-400 text-xs mt-1 animate-pulse">AI is analyzing product features...</p>}
              </div>
              {aiData && (
                <div className="absolute bottom-24 left-4 right-4 bg-white/95 backdrop-blur-md rounded-2xl p-4 shadow-xl max-h-[30%] overflow-y-auto">
                  <h4 className="font-bold text-[#401598] mb-2 flex items-center gap-2"><span className="material-symbols-outlined text-[18px]">auto_awesome</span> AI Analysis: {aiData.productName}</h4>
                  <p className="text-xs font-bold text-gray-500 mb-1">Genuine Features:</p>
                  <ul className="text-xs text-gray-700 list-disc pl-4 mb-2">{aiData.genuineFeatures?.map((f:string,i:number)=><li key={i}>{f}</li>)}</ul>
                  <p className="text-xs font-bold text-red-600 mb-1">Red Flags:</p>
                  <ul className="text-xs text-gray-700 list-disc pl-4">{aiData.redFlags?.map((f:string,i:number)=><li key={i}>{f}</li>)}</ul>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-center gap-6 bg-gray-900 rounded-3xl p-4">
          {!img ? (
            <>
              <button onClick={() => fileRef.current?.click()} className="w-14 h-14 bg-gray-800 rounded-full flex items-center justify-center text-white"><span className="material-symbols-outlined">photo_library</span></button>
              <button onClick={snap} disabled={!ready} className="w-20 h-20 bg-[#401598] rounded-full flex items-center justify-center shadow-lg active:scale-95 disabled:opacity-50"><div className="w-16 h-16 bg-white rounded-full flex items-center justify-center"><Camera className="w-8 h-8 text-[#401598]" /></div></button>
              <button onClick={onBack} className="w-14 h-14 bg-gray-800 rounded-full flex items-center justify-center text-white"><X className="w-6 h-6" /></button>
            </>
          ) : (
            <>
              <button onClick={() => { setImg(null); setReady(true); setDetected(''); setAiData(null); window.location.reload(); }} className="w-14 h-14 bg-gray-800 rounded-full flex items-center justify-center text-white"><RefreshCw className="w-6 h-6" /></button>
              <button onClick={() => img && onCapture(img)} className="flex-1 h-14 bg-[#401598] text-white rounded-2xl font-bold flex items-center justify-center gap-2 shadow-lg active:scale-95"><span className="material-symbols-outlined">security</span> Verify Now</button>
            </>
          )}
        </div>
        {error && <div className="bg-red-500/20 text-red-200 p-3 rounded-xl text-sm text-center">{error}</div>}
      </main>
      <canvas ref={canvasRef} className="hidden" />
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { const f = e.target.files?.[0]; if(f) { const r = new FileReader(); r.onload = ev => { setImg(ev.target?.result as string); setReady(false); setDetected('Processing...'); extractFromImage(ev.target?.result as string).then(o => setDetected(o.nafdacNumber || o.barcode || 'No code found')); }; r.readAsDataURL(f); }}} />
    </div>
  );
};

// ============================================================================
// MANUAL & BARCODE ENTRY
// ============================================================================
const ManualCheck: React.FC<{ onSubmit: (n: string) => void; onBack: () => void }> = ({ onSubmit, onBack }) => {
  const [val, setVal] = useState(''); const [err, setErr] = useState('');
  const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); if (!val.trim()) return setErr('Required'); if (!validateNafdacFormat(val).valid) return setErr('Invalid format (e.g. A4-0123)'); onSubmit(val.trim()); };
  return (
    <div className="min-h-screen bg-gradient-to-b from-blue-50 to-white p-5 flex flex-col">
      <header className="flex items-center gap-3 mb-6"><button onClick={onBack} className="w-10 h-10 bg-white rounded-full shadow flex items-center justify-center"><ArrowLeft className="w-5 h-5" /></button><h1 className="text-lg font-bold text-gray-900">NAFDAC Verification</h1></header>
      <form onSubmit={handleSubmit} className="bg-white rounded-3xl shadow-lg p-6 space-y-4 flex-1">
        <div>
          <label className="block text-sm font-bold text-gray-700 mb-2">NAFDAC Registration Number *</label>
          <input value={val} onChange={e => { setVal(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '')); setErr(''); }} placeholder="e.g. A4-0123" maxLength={10} className={`w-full px-4 py-4 text-lg font-mono border-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 ${err ? 'border-red-300 bg-red-50' : 'border-gray-200'}`} />
          {err && <p className="text-red-500 text-xs mt-1 flex items-center gap-1"><AlertCircle className="w-3 h-3" /> {err}</p>}
        </div>
        <button type="submit" disabled={!val} className={`w-full py-4 rounded-xl font-bold text-lg flex items-center justify-center gap-2 transition-all ${val ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-200 text-gray-400'}`}><Search className="w-5 h-5" /> Verify Product</button>
      </form>
    </div>
  );
};

const BarcodeEntry: React.FC<{ onSubmit: (b: string) => void; onBack: () => void }> = ({ onSubmit, onBack }) => {
  const [val, setVal] = useState(''); const [err, setErr] = useState('');
  const handleSubmit = (e: React.FormEvent) => { e.preventDefault(); const c = val.replace(/[\s-]/g,''); if(c.length<8||c.length>14) return setErr('8-14 digits required'); if(!/^\d+$/.test(c)) return setErr('Numbers only'); onSubmit(c); };
  return (
    <div className="min-h-screen bg-gradient-to-b from-purple-50 to-white p-5 flex flex-col">
      <header className="flex items-center gap-3 mb-6"><button onClick={onBack} className="w-10 h-10 bg-white rounded-full shadow flex items-center justify-center"><ArrowLeft className="w-5 h-5" /></button><h1 className="text-lg font-bold text-gray-900">Barcode Verification</h1></header>
      <form onSubmit={handleSubmit} className="bg-white rounded-3xl shadow-lg p-6 space-y-4 flex-1">
        <div>
          <label className="block text-sm font-bold text-gray-700 mb-2">Barcode Number *</label>
          <input value={val} onChange={e => { setVal(e.target.value.replace(/\D/g,'')); setErr(''); }} placeholder="e.g. 6156000100158" maxLength={14} inputMode="numeric" className={`w-full px-4 py-4 text-lg font-mono border-2 rounded-xl focus:outline-none ${err ? 'border-red-300' : 'border-gray-200'}`} />
          {err && <p className="text-red-500 text-xs mt-1">{err}</p>}
        </div>
        <button type="submit" disabled={!val} className={`w-full py-4 rounded-xl font-bold text-lg ${val ? 'bg-purple-600 text-white' : 'bg-gray-200 text-gray-400'}`}>Verify Barcode</button>
      </form>
    </div>
  );
};

// ============================================================================
// PROCESSING & RESULTS
// ============================================================================
const ProcessingScreen: React.FC<{ stage: ProcessingStage; source?: string }> = ({ stage, source }) => (
  <div className="min-h-screen bg-gray-900 flex flex-col items-center justify-center p-6 text-white">
    <div className="w-24 h-24 rounded-full border-4 border-[#6cf8bb]/30 border-t-[#6cf8bb] animate-spin mb-6 flex items-center justify-center"><Database className="w-10 h-10 text-[#6cf8bb]" /></div>
    <h2 className="text-xl font-bold mb-2 capitalize">{stage.replace('_',' ')}...</h2>
    {source && <p className="text-[#6cf8bb] text-sm mb-8">Checking: {source}</p>}
  </div>
);

const ResultsDashboard: React.FC<{ result: VerificationResult; onNav: (s: AppScreen) => void; onRescan: () => void }> = ({ result, onNav, onRescan }) => {
  const isSafe = result.overallStatus === 'safe'; const isWarn = result.overallStatus === 'warning'; const isFake = result.overallStatus === 'counterfeit';
  const cfg = isSafe ? {g:'from-green-50 to-white', c:'bg-green-100 text-green-800', t:'Verified ✓', h:'Authentic Product', s:`${result.details.sourcesFound} sources confirmed.`} : isWarn ? {g:'from-amber-50 to-white', c:'bg-amber-100 text-amber-800', t:'Warning ⚠', h:'Limited Data', s:'Exercise caution.'} : {g:'from-red-50 to-white', c:'bg-red-100 text-red-800', t:'Counterfeit ✕', h:'Likely Fake', s:'HIGH RISK. Do not use.'};
  const [pdfLoading, setPdfLoading] = useState(false);
  
  const getTips = () => {
    const n = (result.productName||'').toLowerCase();
    if(n.includes('paracetamol')) return ['Check for holographic Emzor seal on box flap.', 'Verify dot-matrix batch number (not sticker).', 'Blister pack foil must be intact.'];
    if(n.includes('indomie')) return ['Verify Dufil Prima Foods logo is sharp.', 'Check net weight matches package size.', 'Look for NAFDAC number on back panel.'];
    return ['Check packaging quality and print clarity.', 'Verify NAFDAC number matches product name.', 'Look for holographic security seals.'];
  };

  const shareAsPDF = async () => {
    setPdfLoading(true);
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF();
      doc.setFillColor(64, 21, 152); doc.rect(0, 0, 210, 40, 'F');
      doc.setTextColor(255, 255, 255); doc.setFontSize(24); doc.text('ConfirmAm Verification Report', 105, 20, { align: 'center' });
      doc.setTextColor(0, 0, 0); doc.setFontSize(14); doc.text(`Result: ${cfg.h}`, 20, 60);
      doc.setFontSize(12); doc.text(`Product: ${result.productName || 'Unknown'}`, 20, 75);
      doc.text(`NAFDAC No: ${result.nafdacNumber || 'N/A'}`, 20, 85);
      doc.text(`Manufacturer: ${result.manufacturer || 'Unknown'}`, 20, 95);
      doc.text(`Confidence: ${Math.round(result.overallConfidence)}%`, 20, 105);
      doc.text(`Date: ${new Date().toLocaleString('en-NG')}`, 20, 115);
      doc.setFontSize(14); doc.text('Sources:', 20, 135); doc.setFontSize(11);
      result.sources.forEach((s, i) => doc.text(`${i+1}. ${s.name}: ${s.status}`, 25, 145 + (i*8)));
      doc.save(`ConfirmAm_Report_${Date.now()}.pdf`);
      const text = `ConfirmAm Result: ${cfg.h} for ${result.productName || 'Unknown'}. Confidence: ${Math.round(result.overallConfidence)}%.`;
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    } catch (error) { console.error('PDF failed:', error); } finally { setPdfLoading(false); }
  };

  return (
    <div className={`min-h-screen bg-gradient-to-b ${cfg.g} p-5`}>
      <header className="fixed top-0 w-full z-50 pt-safe bg-white/90 backdrop-blur-xl shadow-sm mb-4">
        <div className="h-16 px-4 max-w-md mx-auto flex items-center justify-between">
          <button onClick={() => onNav('home')} className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center active:scale-95"><ArrowLeft className="w-5 h-5 text-gray-900" /></button>
          <h1 className="font-bold text-gray-900">Verification Result</h1>
          <div className="w-10" />
        </div>
      </header>
      <div className="max-w-md mx-auto bg-white rounded-3xl shadow-xl overflow-hidden mt-20 mb-8">
        <div className={`${isSafe?'bg-green-600':isWarn?'bg-amber-500':'bg-red-600'} p-6 text-white text-center`}>
          <div className="w-20 h-20 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-3"><CheckCircle className="w-10 h-10" /></div>
          <div className="inline-block bg-white/20 px-4 py-1 rounded-full mb-2"><span className="font-bold text-sm">{cfg.t}</span></div>
          <h1 className="text-2xl font-bold">{cfg.h}</h1>
          <p className="text-sm opacity-90 mt-1">{result.productName || 'Unknown Product'}</p>
          <div className="mt-4 bg-white/20 rounded-xl p-3 flex justify-between items-center"><span className="text-sm font-medium">Confidence</span><span className="font-bold text-lg">{Math.round(result.overallConfidence)}%</span></div>
        </div>
        <div className="p-5 space-y-4">
          {isSafe && (
            <div className="bg-[#e8ddff] border border-[#401598]/20 rounded-2xl p-4">
              <h3 className="font-bold text-[#401598] mb-2 flex items-center gap-2"><span className="material-symbols-outlined text-[18px]">visibility</span> Visual Verification Guide</h3>
              <ul className="space-y-2">{getTips().map((t,i)=><li key={i} className="flex items-start gap-2 text-sm text-gray-800"><CheckCircle className="w-4 h-4 text-[#006c49] mt-0.5 shrink-0" />{t}</li>)}</ul>
            </div>
          )}
          {result.nafdacNumber && <div className="bg-gray-50 rounded-xl p-3 flex justify-between"><span className="text-gray-500 text-sm">NAFDAC Reg. No</span><span className="font-mono font-bold text-gray-900">{result.nafdacNumber}</span></div>}
          {result.manufacturer && <div className="bg-gray-50 rounded-xl p-3 flex justify-between"><span className="text-gray-500 text-sm">Manufacturer</span><span className="text-gray-900 text-sm text-right">{result.manufacturer}</span></div>}
          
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

const SourceCard: React.FC<{ source: SourceResult }> = ({ source }) => {
  const [exp, setExp] = useState(false);
  const bg = source.status==='found'?'bg-green-50 border-green-200':source.status==='error'?'bg-red-50 border-red-200':'bg-gray-50 border-gray-200';
  const badge = source.status==='found'?'bg-green-100 text-green-700':source.status==='error'?'bg-red-100 text-red-700':'bg-gray-100 text-gray-600';
  return (
    <div className={`${bg} border rounded-xl overflow-hidden`}>
      <button onClick={() => setExp(!exp)} className="w-full p-3 flex items-center gap-2 text-left">
        <div className="w-7 h-7 rounded-lg bg-white flex items-center justify-center shrink-0 overflow-hidden">
          <Logo
            src={SOURCE_LOGOS[source.id]?.src || '/logos/confirmam.png'}
            alt={source.name}
            size={22}
            fallbackIcon={SOURCE_LOGOS[source.id]?.fallback || 'database'}
            className="text-gray-600"
          />
        </div>
        <span className="text-sm font-bold text-gray-800 flex-1">{source.name}</span>
        <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${badge}`}>{source.status.replace('_',' ')}</span>
        <span className={`text-xs transition-transform ${exp?'rotate-180':''}`}>▾</span>
      </button>
      {exp && source.productDetails && (
        <div className="border-t border-gray-200 bg-white p-3 text-xs space-y-1">
          {Object.entries(source.productDetails).map(([k,v]) => v && v!=='N/A' && <div key={k} className="flex justify-between"><span className="text-gray-500 font-semibold">{k}:</span><span className="text-gray-900 text-right">{v}</span></div>)}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// REPORT SCREEN
// ============================================================================
const ReportScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [prod, setProd] = useState(''); const [naf, setNaf] = useState(''); const [flags, setFlags] = useState<string[]>([]);
  const [state, setState] = useState(''); const [market, setMarket] = useState(''); const [anon, setAnon] = useState(true);
  const [loc, setLoc] = useState<any>(null); const [locLoad, setLocLoad] = useState(false); const [success, setSuccess] = useState(false); const [ticket, setTicket] = useState('');

  const toggleFlag = (id: string) => setFlags(p => p.includes(id) ? p.filter(x=>x!==id) : [...p, id]);
  
  const detectLoc = () => {
    setLocLoad(true);
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const { latitude, longitude } = pos.coords;
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&addressdetails=1&zoom=18`);
        const data = await res.json(); const addr = data.address || {};
        setLoc({ lat: latitude, lng: longitude, address: data.display_name });
        const s = (addr.state || addr.region || '').toLowerCase();
        if(s.includes('lagos')) setState('lagos'); else if(s.includes('abuja')) setState('abuja'); else if(s.includes('kano')) setState('kano'); else if(s.includes('rivers')) setState('rivers'); else if(s.includes('anambra')) setState('anambra'); else if(s.includes('oyo')) setState('oyo'); else setState('other');
        const poi = addr.shop || addr.amenity || addr.building || addr.tourism;
        if (poi) setMarket(poi);
        else { const road = addr.road || addr.highway; const sub = addr.suburb || addr.village || addr.neighbourhood; if (road && sub) setMarket(`${sub} (near ${road})`); else if (road) setMarket(road); else if (sub) setMarket(sub); }
      } catch { setLoc({lat:latitude, lng:longitude}); } finally { setLocLoad(false); }
    }, () => setLocLoad(false), { enableHighAccuracy: true });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const newTicket = '#IED-' + Math.floor(10000 + Math.random() * 90000);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      await supabase.from('reports').insert([{ user_id: user?.id, ticket_id: newTicket, product_name: prod, nafdac_number: naf, anomalies: flags, state, market_spot: market, location_lat: loc?.lat, location_lng: loc?.lng, is_anonymous: anon }]);
      setTicket(newTicket); setSuccess(true);
    } catch { alert('Failed to submit'); }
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
      <header className="flex items-center gap-3 mb-6"><button onClick={onBack} className="w-10 h-10 bg-white rounded-full shadow flex items-center justify-center"><ArrowLeft className="w-5 h-5" /></button><h1 className="text-lg font-bold">Report Counterfeit</h1></header>
      <form onSubmit={submit} className="space-y-4">
        <div className="bg-white rounded-2xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-gray-900">1. Product Details</h2>
          <input value={prod} onChange={e=>setProd(e.target.value)} required placeholder="Product Name *" className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#401598] outline-none" />
          <input value={naf} onChange={e=>setNaf(e.target.value.toUpperCase())} placeholder="NAFDAC Number (Optional)" className="w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#401598] outline-none" />
        </div>
        <div className="bg-white rounded-2xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-gray-900">2. Red Flags</h2>
          <div className="flex flex-wrap gap-2">
            {['Faded packaging','Suspicious smell','No NAFDAC number','Expired/Relabelled','Mismatched barcode'].map((f,i) => (
              <button key={i} type="button" onClick={()=>toggleFlag(f)} className={`px-3 py-2 rounded-full text-xs font-bold ${flags.includes(f)?'bg-[#401598] text-white':'bg-gray-100 text-gray-600'}`}>{f}</button>
            ))}
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 shadow-sm space-y-3">
          <h2 className="font-bold text-gray-900">3. Location</h2>
          <button type="button" onClick={detectLoc} disabled={locLoad} className="w-full p-3 bg-[#6cf8bb]/20 text-[#006c49] rounded-xl font-bold flex items-center justify-center gap-2 disabled:opacity-50">
            <span className="material-symbols-outlined text-[18px]">{locLoad?'hourglass_empty':'my_location'}</span> {locLoad?'Detecting...':'Auto-Detect Location'}
          </button>
          {loc && <div className="bg-green-50 p-3 rounded-xl text-xs text-green-800"><p className="font-bold">Location Detected:</p><p className="truncate">{loc.address}</p>{market && <p className="mt-1 font-bold">Store/Market auto-filled: {market}</p>}</div>}
          <select value={state} onChange={e=>setState(e.target.value)} required className="w-full p-3 border border-gray-200 rounded-xl outline-none">
            <option value="">Select State *</option><option value="lagos">Lagos</option><option value="abuja">Abuja</option><option value="kano">Kano</option><option value="rivers">Rivers</option><option value="anambra">Anambra</option><option value="oyo">Oyo</option><option value="other">Other</option>
          </select>
          <input value={market} onChange={e=>setMarket(e.target.value)} required placeholder="Store / Marketplace Name *" className="w-full p-3 border border-gray-200 rounded-xl outline-none" />
        </div>
        <div className="bg-white rounded-2xl p-4 shadow-sm flex items-center justify-between">
          <span className="font-bold text-gray-900">Submit Anonymously</span>
          <button type="button" onClick={()=>setAnon(!anon)} className={`w-12 h-7 rounded-full p-1 transition-colors ${anon?'bg-[#401598]':'bg-gray-300'}`}><div className={`w-5 h-5 bg-white rounded-full shadow transform transition-transform ${anon?'translate-x-5':'translate-x-0'}`}></div></button>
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
  const [hist, setHist] = useState<any[]>([]); const [filter, setFilter] = useState<'all'|'safe'|'counterfeit'|'warning'>('all');
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) { const r = await getHistory(user.id); setHist(r || []); }
      else { const l = localStorage.getItem('confirmam_history'); if(l) setHist(JSON.parse(l)); }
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
  return (
    <div className="min-h-screen bg-gray-50 p-5">
      <h1 className="text-2xl font-bold text-gray-900 mb-4">Verification History</h1>
      <div className="flex gap-2 mb-4 overflow-x-auto pb-2">
        {[{k:'all',l:'All'},{k:'safe',l:'Genuine'},{k:'counterfeit',l:'Fake'},{k:'warning',l:'Warning'}].map(f => (
          <button key={f.k} onClick={() => setFilter(f.k as any)} className={`px-4 py-2 rounded-full font-bold text-sm whitespace-nowrap ${filter===f.k?'bg-[#401598] text-white shadow-lg':'bg-white text-gray-600 border border-gray-200'}`}>{f.l}</button>
        ))}
      </div>
      {filteredHist.length === 0 ? <div className="text-center py-20 text-gray-500">No {filter==='all'?'':filter} records found.</div> : (
        <div className="space-y-3">
          {filteredHist.map((h:any) => (
            <div key={h.id} onClick={() => onVerify(h.input_type==='nafdac'?{nafdacNumber:h.input}:{barcode:h.input})} className="bg-white p-4 rounded-2xl shadow-sm flex items-center gap-4 active:scale-95 cursor-pointer">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${h.status==='safe'?'bg-green-100 text-green-700':h.status==='counterfeit'?'bg-red-100 text-red-700':'bg-amber-100 text-amber-700'}`}><span className="material-symbols-outlined">{h.status==='safe'?'verified':h.status==='counterfeit'?'block':'warning'}</span></div>
              <div className="flex-1 min-w-0"><h4 className="font-bold text-gray-900 truncate">{h.product_name||'Unknown'}</h4><p className="text-xs text-gray-500 truncate">{h.input_type}: {h.input}</p><p className="text-[10px] text-gray-400 mt-1">{new Date(h.created_at).toLocaleDateString()}</p></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// PROFILE SCREEN
// ============================================================================
const ProfileScreen: React.FC<{ user: UserProfile; onUpdate: (u: UserProfile) => void; onSignOut: () => void; onNav: (s: AppScreen) => void; onOpenLegal: (t: LegalType, onAccept?: () => void) => void }> = ({ user, onUpdate, onSignOut, onNav, onOpenLegal }) => {
  const toggleRecall = async () => { const u = {...user, recallAlertsEnabled: !user.recallAlertsEnabled}; onUpdate(u); if(user.id) await updateProfile(user.id, {recall_alerts_enabled: u.recallAlertsEnabled}); };
  const signOut = async () => { if(window.confirm('Sign out?')) { await supabase.auth.signOut(); onSignOut(); } };
  const delAcc = async () => { if(window.confirm('Delete account permanently?')) { if(user.id) { await supabase.from('profiles').delete().eq('id',user.id); await supabase.from('verification_history').delete().eq('user_id',user.id); } await supabase.auth.signOut(); onSignOut(); } };

  return (
    <div className="min-h-screen bg-gray-50 p-5 pb-24">
      <div className="bg-white rounded-3xl p-5 shadow-sm mb-4 relative overflow-hidden">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 bg-[#e8ddff] rounded-2xl flex items-center justify-center p-1 overflow-hidden">
            <Logo src="/logos/confirmam.png" alt="ConfirmAm" size={48} fallbackIcon="person" className="text-[#401598]" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-gray-900 truncate">{user.fullName}</h1>
            <p className="text-sm text-gray-500 truncate">{user.email}</p>
            <p className="text-sm text-gray-500">{user.phone}</p>
          </div>
        </div>
        <div className="mt-4 p-3 bg-[#e8ddff]/50 rounded-2xl flex justify-between items-center"><span className="font-bold text-[#401598] text-sm">{user.role==='merchant'?'Licensed Pharmacist':'Community Scout'} • Tier 2</span><span className="bg-white px-2 py-1 rounded-full text-[10px] font-bold text-[#401598]">Top 5%</span></div>
      </div>
      <div className="grid grid-cols-3 gap-3 mb-4">
        <div className="bg-white p-3 rounded-2xl shadow-sm text-center"><p className="text-2xl font-extrabold text-gray-900">{user.scansVerified}</p><p className="text-[10px] text-gray-500 font-bold uppercase">Scans</p></div>
        <div className="bg-white p-3 rounded-2xl shadow-sm text-center"><p className="text-2xl font-extrabold text-red-600">{user.fakesCaught}</p><p className="text-[10px] text-gray-500 font-bold uppercase">Fakes</p></div>
        <div className="bg-white p-3 rounded-2xl shadow-sm text-center"><p className="text-2xl font-extrabold text-[#401598]">₦0</p><p className="text-[10px] text-gray-500 font-bold uppercase">Cost</p></div>
      </div>
      <div className="bg-white rounded-2xl shadow-sm mb-4 overflow-hidden">
        <button onClick={() => onNav('history')} className="w-full p-4 flex items-center justify-between border-b border-gray-100 active:bg-gray-50"><div className="flex items-center gap-3"><div className="w-10 h-10 bg-[#e8ddff] rounded-xl flex items-center justify-center"><span className="material-symbols-outlined text-[#401598]">receipt_long</span></div><div className="text-left"><p className="font-bold text-gray-900">Verification Logbook</p><p className="text-xs text-gray-500">{user.scansVerified} items scanned</p></div></div><span className="material-symbols-outlined text-gray-400">chevron_right</span></button>
        <button onClick={() => onNav('report')} className="w-full p-4 flex items-center justify-between active:bg-gray-50"><div className="flex items-center gap-3"><div className="w-10 h-10 bg-red-100 rounded-xl flex items-center justify-center"><span className="material-symbols-outlined text-red-600">policy</span></div><div className="text-left"><p className="font-bold text-gray-900">NAFDAC Filings</p><p className="text-xs text-gray-500">2 cases pending</p></div></div><span className="material-symbols-outlined text-gray-400">chevron_right</span></button>
      </div>
      <div className="bg-white rounded-2xl shadow-sm mb-4 p-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3"><div className="w-10 h-10 bg-green-100 rounded-xl flex items-center justify-center"><span className="material-symbols-outlined text-green-700">chat</span></div><div><p className="font-bold text-gray-900">Recall Notifications</p><p className="text-xs text-gray-500">Instant WhatsApp + SMS alerts</p></div></div>
          <button onClick={toggleRecall} className={`w-12 h-7 rounded-full p-1 ${user.recallAlertsEnabled?'bg-[#401598]':'bg-gray-300'}`}><div className={`w-5 h-5 bg-white rounded-full shadow transform transition-transform ${user.recallAlertsEnabled?'translate-x-5':'translate-x-0'}`}></div></button>
        </div>
        <a href="tel:08006233221" className="flex items-center gap-3 p-2 rounded-xl hover:bg-gray-50"><div className="w-10 h-10 bg-green-100 rounded-xl flex items-center justify-center"><span className="material-symbols-outlined text-green-700">support_agent</span></div><div><p className="font-bold text-gray-900">NAFDAC Hotline</p><p className="text-xs text-gray-500">0800-1-NAFDAC</p></div></a>
      </div>
      <div className="space-y-3">
        <button onClick={signOut} className="w-full h-12 bg-gray-200 text-gray-800 rounded-2xl font-bold flex items-center justify-center gap-2"><span className="material-symbols-outlined">logout</span> Sign Out</button>
        <button onClick={delAcc} className="w-full text-red-600 font-bold text-sm uppercase tracking-wide">Delete Account & Data</button>
      </div>
      <FooterLinks onOpen={onOpenLegal} />
    </div>
  );
};

// ============================================================================
// AUTH SCREENS (with ConfirmAm logo)
// ============================================================================
const SignInScreen: React.FC<{ onGoSignUp: () => void; onBack: () => void }> = ({ onGoSignUp, onBack }) => {
  const [method, setMethod] = useState<'email'|'phone'>('email'); const [email, setEmail] = useState(''); const [phone, setPhone] = useState(''); const [pass, setPass] = useState(''); const [load, setLoad] = useState(false); const [err, setErr] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setLoad(true);
    try {
      const credentials = method === 'email' ? { email, password: pass } : { phone: phone.startsWith('+234')?phone:`+234${phone}`, password: pass };
      const { error } = await supabase.auth.signInWithPassword(credentials);
      if (error) throw error;
    } catch (e: any) { setErr(e.message || 'Login failed'); } finally { setLoad(false); }
  };
  return (
    <div className="min-h-screen bg-white p-5 flex flex-col">
      <header className="flex items-center gap-3 mb-8"><button onClick={onBack} className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center"><ArrowLeft className="w-5 h-5" /></button><h1 className="text-lg font-bold">Sign In</h1></header>
      <div className="text-center mb-8">
        <div className="w-20 h-20 bg-[#e8ddff] rounded-3xl flex items-center justify-center mx-auto mb-4 p-2">
          <Logo src="/logos/confirmam.png" alt="ConfirmAm" size={64} fallbackIcon="verified_user" className="text-[#401598]" />
        </div>
        <h2 className="text-2xl font-extrabold text-gray-900">Welcome Back</h2>
        <p className="text-sm text-gray-500 mt-2">Sign in to access your logs and reports.</p>
      </div>
      <form onSubmit={submit} className="space-y-4 flex-1">
        <div className="flex bg-gray-100 p-1 rounded-xl">
          <button type="button" onClick={()=>setMethod('email')} className={`flex-1 py-2 rounded-lg font-bold text-sm ${method==='email'?'bg-white shadow text-[#401598]':'text-gray-500'}`}>Email</button>
          <button type="button" onClick={()=>setMethod('phone')} className={`flex-1 py-2 rounded-lg font-bold text-sm ${method==='phone'?'bg-white shadow text-[#401598]':'text-gray-500'}`}>Phone</button>
        </div>
        {method === 'email' ? (
          <input value={email} onChange={e=>setEmail(e.target.value)} required type="email" autoComplete="email" placeholder="Email Address" className="w-full p-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#401598] outline-none" />
        ) : (
          <div className="flex items-center border border-gray-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-[#401598]">
            <span className="bg-gray-100 px-3 py-4 font-bold text-gray-700">🇳🇬 +234</span>
            <input value={phone} onChange={e=>setPhone(e.target.value.replace(/\D/g,''))} required type="tel" autoComplete="tel" placeholder="803 123 4567" className="flex-1 p-4 outline-none" />
          </div>
        )}
        <input value={pass} onChange={e=>setPass(e.target.value)} required type="password" autoComplete="current-password" placeholder="Password" className="w-full p-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#401598] outline-none" />
        {err && <div className="bg-red-50 text-red-600 p-3 rounded-xl text-sm flex items-center gap-2"><AlertCircle className="w-4 h-4" />{err}</div>}
        <button type="submit" disabled={load} className="w-full h-14 bg-[#401598] text-white rounded-2xl font-bold text-lg shadow-lg active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2">{load?<><span className="material-symbols-outlined animate-spin">progress_activity</span>Signing in...</>:<>Sign In<span className="material-symbols-outlined">arrow_forward</span></>}</button>
      </form>
      <p className="text-center text-sm text-gray-500 mt-6">Don't have an account? <button onClick={onGoSignUp} className="text-[#401598] font-bold">Sign Up</button></p>
    </div>
  );
};

const SignUpScreen: React.FC<{ onSignUp: () => void; onGoSignIn: () => void; onBack: () => void; onOpenLegal: (t: LegalType, onAccept?: () => void) => void }> = ({ onSignUp, onGoSignIn, onBack, onOpenLegal }) => {
  const [role, setRole] = useState<UserRole>('consumer'); const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [email, setEmail] = useState(''); const [state, setState] = useState('');
  const [pass, setPass] = useState(''); const [confPass, setConfPass] = useState(''); const [showPass, setShowPass] = useState(false); const [alerts, setAlerts] = useState(true); const [terms, setTerms] = useState(false);
  const [load, setLoad] = useState(false); const [err, setErr] = useState('');

  const validPass = pass.length >= 8 && /\d/.test(pass) && /[!@#$%^&*]/.test(pass); const matchPass = pass === confPass && confPass.length > 0;

  const handleOpenLegal = (type: LegalType) => {
    onOpenLegal(type, () => setTerms(true));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (!name.trim()) return setErr('Full name is required'); if (phone.length < 10) return setErr('Valid 10-digit phone required'); if (!email.includes('@')) return setErr('Valid email required');
    if (!state) return setErr('Please select your state'); if (!validPass) return setErr('Password needs 8+ chars, 1 number, 1 symbol'); if (!matchPass) return setErr('Passwords do not match'); if (!terms) return setErr('You must accept the Terms & Privacy Policy');
    
    setLoad(true);
    try {
      const { data, error } = await supabase.auth.signUp({ email, password: pass, phone: phone.startsWith('+234')?phone:`+234${phone}`, options: { data: { full_name: name, phone, state, role } } });
      if (error) throw error;
      if (data.user) { 
        await updateProfile(data.user.id, { full_name: name, phone: phone.startsWith('+234')?phone:`+234${phone}`, email, state, role, recall_alerts_enabled: alerts }); 
        onSignUp();
      }
    } catch (e: any) { setErr(e.message || 'Signup failed. Try again.'); } finally { setLoad(false); }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-5 flex flex-col">
      <header className="flex items-center gap-3 mb-6"><button onClick={onBack} className="w-10 h-10 bg-white rounded-full shadow flex items-center justify-center"><ArrowLeft className="w-5 h-5" /></button><h1 className="text-lg font-bold">Sign Up</h1></header>
      <div className="text-center mb-6">
        <div className="w-20 h-20 bg-[#e8ddff] rounded-full flex items-center justify-center mx-auto mb-3 p-2">
          <Logo src="/logos/confirmam.png" alt="ConfirmAm" size={64} fallbackIcon="verified_user" className="text-[#401598]" />
        </div>
        <h2 className="text-2xl font-extrabold text-gray-900">Create Account</h2>
        <p className="text-sm text-gray-500">Protect yourself against counterfeit drugs.</p>
      </div>
      
      <div className="flex bg-white p-1 rounded-xl shadow-sm mb-4">
        <button type="button" onClick={()=>setRole('consumer')} className={`flex-1 py-2 rounded-lg font-bold text-sm ${role==='consumer'?'bg-[#401598] text-white':'text-gray-500'}`}>Individual</button>
        <button type="button" onClick={()=>setRole('merchant')} className={`flex-1 py-2 rounded-lg font-bold text-sm ${role==='merchant'?'bg-[#401598] text-white':'text-gray-500'}`}>Pharmacist</button>
      </div>

      <form onSubmit={submit} className="space-y-3 flex-1">
        <input value={name} onChange={e=>setName(e.target.value)} required autoComplete="name" placeholder="Full Legal Name" className="w-full p-4 bg-white border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-[#401598]" />
        <div className="flex items-center bg-white border border-gray-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-[#401598]">
          <span className="bg-gray-100 px-3 py-4 font-bold text-gray-700">🇳🇬 +234</span>
          <input value={phone} onChange={e=>setPhone(e.target.value.replace(/\D/g,''))} required autoComplete="tel" placeholder="803 123 4567" className="flex-1 p-4 outline-none" />
        </div>
        <input value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email" type="email" placeholder="Email Address" className="w-full p-4 bg-white border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-[#401598]" />
        <select value={state} onChange={e=>setState(e.target.value)} required autoComplete="address-level1" className="w-full p-4 bg-white border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-[#401598]">
          <option value="">Select State *</option><option value="Lagos">Lagos</option><option value="Abuja">Abuja</option><option value="Kano">Kano</option><option value="Rivers">Rivers</option><option value="Oyo">Oyo</option><option value="Anambra">Anambra</option><option value="other">Other</option>
        </select>
        
        <div className="relative">
          <input value={pass} onChange={e=>setPass(e.target.value)} required autoComplete="new-password" type={showPass?'text':'password'} placeholder="Password (8+ chars, 1 number, 1 symbol)" className="w-full p-4 bg-white border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-[#401598] pr-12" />
          <button type="button" onClick={()=>setShowPass(!showPass)} className="absolute right-3 top-4 text-gray-400"><span className="material-symbols-outlined">{showPass?'visibility_off':'visibility'}</span></button>
        </div>
        <div className="relative">
          <input value={confPass} onChange={e=>setConfPass(e.target.value)} required autoComplete="new-password" type={showPass?'text':'password'} placeholder="Confirm Password" className={`w-full p-4 bg-white border rounded-xl outline-none focus:ring-2 pr-12 ${matchPass?'border-green-500 focus:ring-green-500':'border-gray-200 focus:ring-[#401598]'}`} />
          {matchPass && <span className="absolute right-3 top-4 text-green-500 material-symbols-outlined">check_circle</span>}
        </div>

        <div className="flex items-start gap-2 p-2">
          <input type="checkbox" checked={terms} onChange={e=>setTerms(e.target.checked)} className="mt-1 w-5 h-5 rounded border-gray-300 text-[#401598] focus:ring-[#401598]" />
          <label className="text-xs text-gray-600 leading-relaxed">
            I have read and agree to the <button type="button" onClick={()=>handleOpenLegal('terms')} className="text-[#401598] font-bold underline">Terms of Service</button> and <button type="button" onClick={()=>handleOpenLegal('privacy')} className="text-[#401598] font-bold underline">Privacy Policy</button>.
          </label>
        </div>

        {err && <div className="bg-red-50 text-red-600 p-3 rounded-xl text-sm flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" />{err}</div>}

        <button type="submit" disabled={load} className="w-full h-14 bg-[#401598] text-white rounded-2xl font-bold text-lg shadow-lg active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2">
          {load ? <><span className="material-symbols-outlined animate-spin">progress_activity</span>Creating...</> : <>Create Account<span className="material-symbols-outlined">arrow_forward</span></>}
        </button>
      </form>
      <p className="text-center text-sm text-gray-500 mt-6">Already have an account? <button onClick={onGoSignIn} className="text-[#401598] font-bold">Sign In</button></p>
    </div>
  );
};

// ============================================================================
// BOTTOM NAV & MAIN APP
// ============================================================================
const BottomNav: React.FC<{ active: string; onNav: (p: string) => void }> = ({ active, onNav }) => (
  <nav className="fixed bottom-0 w-full z-50 pb-safe bg-white/90 backdrop-blur-xl border-t border-gray-200 shadow-[0_-4px_20px_rgba(0,0,0,0.05)]">
    <div className="max-w-md mx-auto h-20 flex items-center justify-around">
      {[{p:'verify',l:'Verify',i:Shield},{p:'history',l:'History',i:History},{p:'report',l:'Report',i:Megaphone},{p:'directory',l:'Directory',i:BookOpen},{p:'account',l:'Account',i:Keyboard}].map(it => (
        <button key={it.p} onClick={()=>onNav(it.p)} className={`flex flex-col items-center justify-center w-16 h-14 rounded-2xl transition-colors ${active===it.p?'text-[#401598] font-bold':'text-gray-400'}`}>
          <it.i className="w-6 h-6" /><span className="text-[10px] mt-0.5">{it.l}</span>
        </button>
      ))}
    </div>
  </nav>
);

function App() {
  const [screen, setScreen] = useState<AppScreen>('signin');
  const [res, setRes] = useState<VerificationResult | null>(null);
  const [stage, setStage] = useState<ProcessingStage>('analyzing');
  const [src, setSrc] = useState('');
  const [err, setErr] = useState('');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [load, setLoad] = useState(true);
  const [legal, setLegal] = useState<{ type: LegalType; onAccept?: () => void } | null>(null);

  useEffect(() => {
    const checkSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          const p = await getProfile(session.user.id);
          if(p) setUser({
            id:p.id, fullName:p.full_name, phone:p.phone||'', email:p.email||'',
            state:p.state||'', role:p.role||'consumer',
            scansVerified:p.scans_verified||0, fakesCaught:p.fakes_caught||0,
            recallAlertsEnabled:p.recall_alerts_enabled??true, biometricEnabled:p.biometric_enabled??false
          });
          setScreen('home');
        }
      } catch {} finally { setLoad(false); }
    };
    checkSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (ev, sess) => {
      if (ev === 'SIGNED_IN' && sess?.user) {
        try {
          const p = await getProfile(sess.user.id);
          if(p) setUser({
            id:p.id, fullName:p.full_name, phone:p.phone||'', email:p.email||'',
            state:p.state||'', role:p.role||'consumer',
            scansVerified:p.scans_verified||0, fakesCaught:p.fakes_caught||0,
            recallAlertsEnabled:p.recall_alerts_enabled??true, biometricEnabled:p.biometric_enabled??false
          });
          setScreen('home');
        } catch {}
      } else if (ev === 'SIGNED_OUT') { setUser(null); setScreen('signin'); }
    });
    return () => subscription.unsubscribe();
  }, []);

  const nav = useCallback((s: AppScreen) => { 
    const protectedRoutes = ['home', 'camera', 'manual', 'barcode', 'processing', 'results', 'report', 'history', 'profile'];
    if (protectedRoutes.includes(s) && !user) { setScreen('signin'); return; }
    setScreen(s); setErr(''); if(s==='home') { setRes(null); setStage('analyzing'); } 
  }, [user]);
  
  const saveHist = async (r: VerificationResult, i: VerificationInput) => {
    if (!user?.id) return;
    const v = i.nafdacNumber || i.barcode || '';
    const t = i.nafdacNumber ? 'nafdac' : 'barcode';
    try { await saveVerification(user.id, { input: v, input_type: t, product_name: r.productName||'Unknown', status: r.overallStatus, confidence: Math.round(r.overallConfidence) }); } catch {}
  };

  const runVer = useCallback(async (input: VerificationInput, from: AppScreen = 'home') => {
    if (!user) { setScreen('signin'); return; }
    setScreen('processing'); setStage('analyzing'); setErr('');
    try {
      setStage('extracting'); setSrc('Initializing...'); await new Promise(r=>setTimeout(r,300));
      setStage('verifying'); const r = await runMultiSourceVerification(input, (_,s)=>setSrc(s));
      setStage('completing'); await new Promise(r=>setTimeout(r,400)); setRes(r); await saveHist(r, input); setScreen('results');
    } catch (e) { setErr(e instanceof Error?e.message:'Failed'); setScreen(from); }
  }, [user]);

  const handleSnap = useCallback(async (img: string) => {
    if (!user) { setScreen('signin'); return; }
    setScreen('processing'); setStage('analyzing'); setErr('');
    try {
      setStage('extracting'); setSrc('Extracting...'); const ocr = await extractFromImage(img);
      const inp: VerificationInput = {};
      if (ocr.nafdacNumber) inp.nafdacNumber = ocr.nafdacNumber; if (ocr.barcode) inp.barcode = ocr.barcode;
      if (ocr.batchNumber) inp.batchNumber = ocr.batchNumber; if (ocr.expiryDate) inp.expiryDate = ocr.expiryDate;
      if (!inp.nafdacNumber && !inp.barcode && !inp.batchNumber) { setErr('No code detected. Try manual entry.'); setScreen('home'); return; }
      setStage('verifying'); setSrc('Verifying...'); const r = await runMultiSourceVerification(inp, (_,s)=>setSrc(s));
      setStage('completing'); await new Promise(r=>setTimeout(r,400)); setRes(r); await saveHist(r, inp); setScreen('results');
    } catch (e) { setErr(e instanceof Error?e.message:'Failed'); setScreen('home'); }
  }, [user]);

  const handleSignOut = async () => { await supabase.auth.signOut(); setUser(null); setScreen('signin'); };
  const updateUser = async (u: UserProfile) => { setUser(u); if(u.id) { try { await updateProfile(u.id, {full_name:u.fullName, phone:u.phone, email:u.email, state:u.state, role:u.role, recall_alerts_enabled:u.recallAlertsEnabled, biometric_enabled:u.biometricEnabled}); } catch {} } };
  const bottomNav = (p: string) => { if(p==='verify') nav('home'); else if(p==='history') nav('history'); else if(p==='report') nav('report'); else if(p==='account') nav('profile'); else nav('home'); };

  if (load) return <div className="min-h-screen bg-white flex items-center justify-center"><div className="w-12 h-12 border-4 border-[#401598]/30 border-t-[#401598] rounded-full animate-spin"></div></div>;

  if (!user) {
    return (
      <div className="relative min-h-screen w-full bg-gray-50 font-sans">
        {screen === 'signin' && <SignInScreen onGoSignUp={() => setScreen('signup')} onBack={() => setScreen('signin')} />}
        {screen === 'signup' && <SignUpScreen onSignUp={() => {}} onGoSignIn={() => setScreen('signin')} onBack={() => setScreen('signin')} onOpenLegal={(type, onAccept) => setLegal({ type, onAccept })} />}
        <CookieBanner />
        {legal && <LegalModal type={legal.type} onClose={() => setLegal(null)} onAccept={legal.onAccept ? () => { legal.onAccept?.(); setLegal(null); } : undefined} />}
      </div>
    );
  }

  const showHead = screen === 'home';
  const showNav = screen === 'home' || screen === 'report' || screen === 'history' || screen === 'profile';
  const activeNav = screen === 'report' ? 'report' : screen === 'history' ? 'history' : screen === 'profile' ? 'account' : 'verify';

  return (
    <div className="relative min-h-screen w-full bg-gray-50 font-sans">
      {err && <div className="fixed top-4 left-4 right-4 z-50 max-w-md mx-auto animate-slide-down"><div className="bg-red-600 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-3"><span className="text-sm flex-1">{err}</span><button onClick={()=>setErr('')} className="text-white/80">✕</button></div></div>}
      
      {showHead && (
        <header className="fixed top-0 w-full z-50 pt-safe bg-white/90 backdrop-blur-xl shadow-sm">
          <div className="h-16 px-4 max-w-md mx-auto flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shadow-md overflow-hidden p-1">
                <Logo src="/logos/confirmam.png" alt="ConfirmAm" size={32} fallbackIcon="verified_user" className="text-[#401598]" />
              </div>
              <div className="flex items-center gap-1"><span className="font-bold text-[#401598] tracking-tight">ConfirmAm</span><span className="px-1.5 py-0.5 rounded-full bg-[#6cf8bb] text-[#006c49] text-[10px] font-bold uppercase">NG</span></div>
            </div>
            <button onClick={() => setScreen('profile')} className="w-9 h-9 rounded-full bg-[#e8ddff] flex items-center justify-center text-[#401598] active:scale-95"><span className="material-symbols-outlined text-[20px]">person</span></button>
          </div>
        </header>
      )}

      <main className={`flex-1 flex flex-col relative w-full max-w-md mx-auto ${showHead ? 'pt-16 pb-24 bg-white px-4' : screen==='report'||screen==='history'||screen==='profile' ? 'bg-gray-50' : ''}`}>
        {screen === 'home' && <HomeHub onNav={nav} onVerify={runVer} onOpenLegal={(type, onAccept) => setLegal({ type, onAccept })} />}
        {screen === 'camera' && <CameraCapture onCapture={handleSnap} onBack={() => nav('home')} />}
        {screen === 'manual' && <ManualCheck onSubmit={(n) => runVer({ nafdacNumber: n }, 'manual')} onBack={() => nav('home')} />}
        {screen === 'barcode' && <BarcodeEntry onSubmit={(b) => runVer({ barcode: b }, 'barcode')} onBack={() => nav('home')} />}
        {screen === 'processing' && <ProcessingScreen stage={stage} source={src} />}
        {screen === 'results' && res && <ResultsDashboard result={res} onNav={nav} onRescan={() => { setRes(null); nav('home'); }} />}
        {screen === 'report' && <ReportScreen onBack={() => nav('home')} />}
        {screen === 'history' && <HistoryScreen onVerify={runVer} />}
        {screen === 'profile' && user && <ProfileScreen user={user} onUpdate={updateUser} onSignOut={handleSignOut} onNav={nav} onOpenLegal={(type, onAccept) => setLegal({ type, onAccept })} />}
      </main>

      {showNav && <BottomNav active={activeNav} onNav={bottomNav} />}
      <CookieBanner />
      {legal && <LegalModal type={legal.type} onClose={() => setLegal(null)} onAccept={legal.onAccept ? () => { legal.onAccept?.(); setLegal(null); } : undefined} />}
    </div>
  );
}

export default App;
