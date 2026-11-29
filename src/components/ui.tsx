/**
 * ConfirmAm UI Primitives
 * Shared components based on Stitch design system
 */

import React from 'react';
import { type LucideIcon } from 'lucide-react';

// ============================================================================
// MATERIAL ICON WRAPPER
// ============================================================================

interface MaterialIconProps {
  name: string;
  size?: number;
  filled?: boolean;
  className?: string;
}

export const MaterialIcon: React.FC<MaterialIconProps> = ({
  name,
  size = 24,
  filled = false,
  className = '',
}) => (
  <span
    className={`material-symbols-outlined ${filled ? 'material-symbols-filled' : ''} ${className}`}
    style={{ fontSize: `${size}px` }}
  >
    {name}
  </span>
);

// ============================================================================
// APP HEADER
// ============================================================================

interface AppHeaderProps {
  title?: string;
  showBack?: boolean;
  onBack?: () => void;
  rightAction?: React.ReactNode;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  title,
  showBack = false,
  onBack,
  rightAction,
}) => (
  <header className="fixed top-0 w-full z-50 pt-safe bg-surface/80 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
    <div className="h-16 px-space-md max-w-[480px] mx-auto flex items-center justify-between">
      <div className="flex items-center gap-space-sm">
        {showBack ? (
          <button
            onClick={onBack}
            className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors active:scale-95"
          >
            <MaterialIcon name="arrow_back" size={24} />
          </button>
        ) : (
          <div className="flex items-center gap-space-sm">
            <div className="w-10 h-10 rounded-xl bg-primary-container flex items-center justify-center text-on-primary shadow-[0_4px_12px_rgba(88,53,176,0.25)]">
              <MaterialIcon name="verified_user" size={22} filled />
            </div>
            <div className="flex items-center gap-space-xs">
              <span className="font-headline-sm text-headline-sm text-primary font-bold tracking-tight">
                ConfirmAm
              </span>
              <span className="px-1.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm uppercase font-bold tracking-wider">
                NG
              </span>
            </div>
          </div>
        )}
      </div>
      {title && !showBack && (
        <h1 className="font-headline-sm text-headline-sm text-on-surface truncate absolute left-1/2 -translate-x-1/2">
          {title}
        </h1>
      )}
      <div className="flex items-center gap-space-sm">
        {rightAction || (
          <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
            <MaterialIcon name="person" size={18} />
          </div>
        )}
      </div>
    </div>
  </header>
);

// ============================================================================
// BOTTOM NAVIGATION
// ============================================================================

interface NavItem {
  path: string;
  label: string;
  icon: string;
}

const NAV_ITEMS: NavItem[] = [
  { path: 'verify', label: 'Verify', icon: 'gpp_maybe' },
  { path: 'history', label: 'History', icon: 'history' },
  { path: 'report', label: 'Report', icon: 'campaign' },
  { path: 'directory', label: 'Directory', icon: 'menu_book' },
];

interface BottomNavProps {
  activePath: string;
  onNavigate: (path: string) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activePath, onNavigate }) => (
  <nav className="fixed bottom-0 w-full z-50 pb-safe bg-surface/85 backdrop-blur-xl shadow-[0_-4px_20px_rgba(88,53,176,0.06)]">
    <div className="max-w-[480px] mx-auto h-20 px-space-sm flex items-center justify-around">
      {NAV_ITEMS.map((item) => {
        const isActive = item.path === activePath;
        return (
          <button
            key={item.path}
            onClick={() => onNavigate(item.path)}
            className={`flex flex-col items-center justify-center w-16 h-14 rounded-2xl transition-colors ${
              isActive
                ? 'text-primary font-semibold'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <MaterialIcon name={item.icon} size={24} filled={isActive} />
            <span className="font-label-md text-label-md mt-0.5">{item.label}</span>
          </button>
        );
      })}
    </div>
  </nav>
);

// ============================================================================
// APP CARD (reusable rounded-3xl card with shadow)
// ============================================================================

interface AppCardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}

export const AppCard: React.FC<AppCardProps> = ({ children, className = '', onClick }) => (
  <div
    onClick={onClick}
    className={`bg-surface-container-lowest rounded-3xl p-5 shadow-[0_8px_24px_-4px_rgba(88,53,176,0.06),0_2px_6px_-1px_rgba(15,23,42,0.03)] ${
      onClick ? 'cursor-pointer active:scale-[0.99] transition-transform' : ''
    } ${className}`}
  >
    {children}
  </div>
);

// ============================================================================
// SECTION HEADER (numbered dot + title)
// ============================================================================

interface SectionHeaderProps {
  number?: number;
  title: string;
  dotColor?: string;
  rightLabel?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  number,
  title,
  dotColor = 'bg-primary-container',
  rightLabel,
}) => (
  <div className="flex items-center justify-between">
    <div className="flex items-center gap-2">
      {number !== undefined && (
        <span className={`w-2 h-2 rounded-full ${dotColor}`} />
      )}
      <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
        {number !== undefined ? `${number}. ` : ''}{title}
      </h2>
    </div>
    {rightLabel && (
      <span className="font-label-sm text-label-sm text-outline">{rightLabel}</span>
    )}
  </div>
);

// ============================================================================
// INPUT FIELD (with Material icon)
// ============================================================================

interface InputFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  icon: string;
  type?: string;
  required?: boolean;
  uppercase?: boolean;
  rightAction?: React.ReactNode;
}

export const InputField: React.FC<InputFieldProps> = ({
  label,
  value,
  onChange,
  placeholder,
  icon,
  type = 'text',
  required = false,
  uppercase = false,
  rightAction,
}) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between">
      <label className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wider font-semibold">
        {label}
        {required && <span className="text-tertiary ml-1">*</span>}
      </label>
      {rightAction}
    </div>
    <div className="relative flex items-center">
      <span className="material-symbols-outlined absolute left-3.5 text-outline text-[20px]">
        {icon}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        className={`w-full h-13 pl-11 pr-4 py-3 bg-surface-container-low text-on-surface rounded-2xl font-body-md text-body-md placeholder:text-outline focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary-container transition-all ${
          uppercase ? 'uppercase' : ''
        }`}
      />
    </div>
  </div>
);

// ============================================================================
// CHIP (for multi-select options)
// ============================================================================

interface ChipProps {
  icon: string;
  label: string;
  selected: boolean;
  onClick: () => void;
}

export const Chip: React.FC<ChipProps> = ({ icon, label, selected, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex items-center gap-1.5 px-3 py-2 rounded-full font-label-md text-label-md transition-all ${
      selected
        ? 'bg-primary text-on-primary'
        : 'bg-surface-container-low text-on-surface-variant'
    }`}
  >
    <MaterialIcon name={icon} size={16} />
    <span>{label}</span>
  </button>
);

// ============================================================================
// PRIMARY BUTTON
// ============================================================================

interface PrimaryButtonProps {
  children: React.ReactNode;
  onClick?: () => void;
  icon?: string;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  fullWidth?: boolean;
  disabled?: boolean;
}

export const PrimaryButton: React.FC<PrimaryButtonProps> = ({
  children,
  onClick,
  icon,
  variant = 'primary',
  fullWidth = true,
  disabled = false,
}) => {
  const variants = {
    primary: 'bg-primary text-on-primary shadow-[0_4px_14px_rgba(88,53,176,0.35)]',
    secondary: 'bg-surface-container-lowest text-on-surface shadow-sm',
    danger: 'bg-tertiary text-on-tertiary shadow-[0_8px_20px_rgba(119,0,13,0.3)]',
    ghost: 'bg-transparent text-primary',
  };

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${fullWidth ? 'w-full' : ''} h-14 rounded-2xl font-label-lg text-label-lg font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]}`}
    >
      {icon && <MaterialIcon name={icon} size={20} />}
      <span>{children}</span>
    </button>
  );
};
