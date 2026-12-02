import React, { useState, useEffect } from 'react';

// ============================================================================
// LEGAL & COMPLIANCE MODALS
// ============================================================================

interface LegalModalProps {
  type: 'privacy' | 'terms' | 'refund' | 'cookie' | 'about';
  onClose: () => void;
}

const LegalContent: Record<string, { title: string; body: string }> = {
  privacy: {
    title: 'Privacy Policy',
    body: `ConfirmAm collects minimal data necessary for product verification. We store your verification history and report filings securely using Supabase. We do not sell your data to third parties. Location data is used solely to localize counterfeit alerts and is not tracked continuously. You can request data deletion at any time via the Profile screen.`,
  },
  terms: {
    title: 'Terms of Service',
    body: `By using ConfirmAm, you agree that verification results are advisory only. ConfirmAm is not liable for health outcomes resulting from product use. Users must not submit false reports. NAFDAC registration numbers are sourced from the public NAFDAC Greenbook.`,
  },
  refund: {
    title: 'Refund Policy',
    body: `ConfirmAm is a free service. No payments are collected, therefore no refunds are applicable.`,
  },
  cookie: {
    title: 'Cookie Policy',
    body: `We use essential cookies to maintain your login session and store your verification history locally. We do not use tracking or advertising cookies.`,
  },
  about: {
    title: 'About ConfirmAm',
    body: `ConfirmAm is a Nigerian regulatory shield helping citizens verify product authenticity against the NAFDAC Greenbook, Open Food Facts, and GS1 Barcode registry. Built with ❤️ for Nigerian consumers.`,
  },
};

export const LegalModal: React.FC<LegalModalProps> = ({ type, onClose }) => {
  const content = LegalContent[type] || LegalContent.about;
  return (
    <div className="fixed inset-0 z-[100] bg-inverse-surface/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-container-lowest rounded-3xl p-6 max-w-md w-full shadow-2xl animate-fade-up">
        <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold mb-4">{content.title}</h2>
        <p className="font-body-md text-body-md text-on-surface-variant leading-relaxed mb-6">{content.body}</p>
        <button onClick={onClose} className="w-full h-12 rounded-2xl bg-primary text-on-primary font-label-lg font-bold active:scale-95">Close</button>
      </div>
    </div>
  );
};

// ============================================================================
// COOKIE CONSENT BANNER
// ============================================================================

export const CookieBanner: React.FC = () => {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const consent = localStorage.getItem('confirmam_cookie_consent');
    if (!consent) setShow(true);
  }, []);

  const accept = () => {
    localStorage.setItem('confirmam_cookie_consent', 'accepted');
    setShow(false);
  };

  if (!show) return null;

  return (
    <div className="fixed bottom-24 left-4 right-4 z-[90] bg-inverse-surface text-inverse-on-surface p-4 rounded-2xl shadow-xl flex flex-col gap-3 animate-slide-up">
      <p className="font-body-sm text-body-sm">We use essential cookies to keep you logged in and save your verification history. No tracking cookies are used.</p>
      <div className="flex gap-2">
        <button onClick={accept} className="flex-1 h-10 rounded-xl bg-primary text-on-primary font-label-md font-bold active:scale-95">Accept</button>
        <button onClick={accept} className="flex-1 h-10 rounded-xl bg-surface-container text-on-surface font-label-md font-bold active:scale-95">Decline</button>
      </div>
    </div>
  );
};

// ============================================================================
// FOOTER LINKS
// ============================================================================

export const FooterLinks: React.FC<{ onOpenModal: (type: any) => void }> = ({ onOpenModal }) => (
  <div className="mt-8 pt-4 border-t border-surface-container-high flex flex-wrap justify-center gap-4 text-outline select-none pb-8">
    <button onClick={() => onOpenModal('privacy')} className="font-label-sm text-label-sm hover:text-primary">Privacy</button>
    <button onClick={() => onOpenModal('terms')} className="font-label-sm text-label-sm hover:text-primary">Terms</button>
    <button onClick={() => onOpenModal('refund')} className="font-label-sm text-label-sm hover:text-primary">Refunds</button>
    <button onClick={() => onOpenModal('cookie')} className="font-label-sm text-label-sm hover:text-primary">Cookies</button>
    <button onClick={() => onOpenModal('about')} className="font-label-sm text-label-sm hover:text-primary">About</button>
  </div>
);
