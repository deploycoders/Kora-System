'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const links = [
  { href: '/platform', label: 'Resumen', exact: true },
  { href: '/platform/plans', label: 'Planes y facturación' },
  { href: '/platform/tenants', label: 'Negocios' },
  { href: '/platform/subscriptions', label: 'Suscripciones' },
  { href: '/platform/rates', label: 'Tasas oficiales' },
  { href: '/platform/audit', label: 'Auditoría global' },
];

export default function PlatformNavigation() {
  const pathname = usePathname();
  return (
    <nav aria-label="Administración global" className="flex gap-1 overflow-x-auto px-3 pb-4 md:flex-col">
      {links.map((link) => {
        const active = link.exact ? pathname === link.href : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={`whitespace-nowrap rounded-md px-3 py-2.5 text-sm transition-colors ${active ? 'bg-white/10 font-medium text-white' : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'}`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
