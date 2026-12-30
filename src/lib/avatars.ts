export interface DefaultAvatar {
  id: string;
  label: string;
  url: string;
}

export const DEFAULT_AVATARS: DefaultAvatar[] = [
  { id: 'prime-emblem', label: 'PRIME Emblem', url: '/avatars/prime-emblem.svg' },
  { id: 'cyber-visor', label: 'Cyber Visor', url: '/avatars/cyber-visor.svg' },
  { id: 'apex-sentinel', label: 'Apex Sentinel', url: '/avatars/apex-sentinel.svg' },
  { id: 'core-prism', label: 'Core Prism', url: '/avatars/core-prism.svg' },
  { id: 'tactical-vanguard', label: 'Tactical Vanguard', url: '/avatars/tactical-vanguard.svg' },
  { id: 'signal-architect', label: 'Signal Architect', url: '/avatars/signal-architect.svg' },
];

export function isSafeAvatarUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/avatars/') ||
    trimmed.startsWith('/api/avatar/uploads/') ||
    trimmed.startsWith('/api/community/uploads/')
  );
}
