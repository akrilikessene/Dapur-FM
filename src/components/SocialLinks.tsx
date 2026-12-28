import React from 'react';
import {
  buildInstagramLink,
  buildTikTokLink,
  buildWhatsAppLink,
  formatSocialHandle,
} from '../utils/format';

interface SocialLinksProps {
  whatsappNumber?: string;
  instagramHandle?: string;
  tiktokHandle?: string;
  variant?: 'light' | 'dark';
  compact?: boolean;
  className?: string;
}

const WhatsAppIcon: React.FC<{className?: string}> = ({className = 'h-4 w-4'}) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.86 9.86 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.85 9.85 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.24-8.24 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.23 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.7-.81-.23-.08-.39-.12-.56.12-.16.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.35-.77-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.57.12.17 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.08.15-1.18-.06-.1-.23-.17-.48-.29Z" />
  </svg>
);

const InstagramIcon: React.FC<{className?: string}> = ({className = 'h-4 w-4'}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.5" r="0.9" fill="currentColor" stroke="none" />
  </svg>
);

const TikTokIcon: React.FC<{className?: string}> = ({className = 'h-4 w-4'}) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48Z" />
  </svg>
);

export const SocialLinks: React.FC<SocialLinksProps> = ({
  whatsappNumber,
  instagramHandle,
  tiktokHandle,
  variant = 'light',
  compact = false,
  className = '',
}) => {
  const waHref = buildWhatsAppLink(whatsappNumber);
  const igHref = buildInstagramLink(instagramHandle);
  const ttHref = buildTikTokLink(tiktokHandle);

  const items = [
    waHref
      ? {
          key: 'wa',
          label: whatsappNumber?.trim() || 'WhatsApp',
          href: waHref,
          title: 'WhatsApp',
          icon: <WhatsAppIcon className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />,
          hoverClass:
            variant === 'dark'
              ? 'hover:text-emerald-300'
              : 'hover:text-emerald-700 hover:border-emerald-200',
        }
      : null,
    igHref
      ? {
          key: 'ig',
          label: formatSocialHandle(instagramHandle),
          href: igHref,
          title: 'Instagram',
          icon: <InstagramIcon className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />,
          hoverClass:
            variant === 'dark'
              ? 'hover:text-rose-300'
              : 'hover:text-rose-800 hover:border-rose-200',
        }
      : null,
    ttHref
      ? {
          key: 'tt',
          label: formatSocialHandle(tiktokHandle),
          href: ttHref,
          title: 'TikTok',
          icon: <TikTokIcon className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />,
          hoverClass:
            variant === 'dark'
              ? 'hover:text-white'
              : 'hover:text-stone-950 hover:border-stone-400',
        }
      : null,
  ].filter(Boolean) as Array<{
    key: string;
    label: string;
    href: string;
    title: string;
    icon: React.ReactNode;
    hoverClass: string;
  }>;

  if (items.length === 0) return null;

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {items.map((item) => (
        <a
          key={item.key}
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${item.title}: ${item.label}`}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
            variant === 'dark'
              ? `text-xs font-medium text-stone-200/90 ${item.hoverClass}`
              : `rounded-lg border border-stone-200/80 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 ${item.hoverClass}`
          }`}
        >
          {item.icon}
          <span>{item.label}</span>
        </a>
      ))}
    </div>
  );
};
