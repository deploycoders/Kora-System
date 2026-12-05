'use client';

import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { formatElapsedDuration } from '../_lib/cash-helpers';

export default function CashElapsedBadge({
  openedAt,
}: {
  openedAt: string;
}) {
  const [elapsed, setElapsed] = useState<string | null>(null);

  useEffect(() => {
    const update = () => {
      setElapsed(formatElapsedDuration(openedAt, Date.now()));
    };
    update();
    const timer = setInterval(update, 60_000);
    return () => clearInterval(timer);
  }, [openedAt]);

  if (!elapsed) return null;

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-(--fg-secondary) tabular-nums">
      <Clock className="size-3.5 text-(--fg-muted) shrink-0" aria-hidden="true" />
      <span>Activa hace {elapsed}</span>
    </span>
  );
}
