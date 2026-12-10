import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../lib/pwa';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2.5 rounded-lg bg-[#111827] border border-[#EF4444]/60 px-3.5 py-2 text-xs font-medium text-white shadow-xl"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#EF4444] shrink-0" aria-hidden="true" />
      <span>Offline Mode — Cached interface &amp; saved history available.</span>
    </div>
  );
}
