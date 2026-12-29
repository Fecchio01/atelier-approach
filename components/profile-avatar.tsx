'use client';

import { useState } from 'react';
import Image from 'next/image';

export function ProfileAvatar({ name, src, className = '' }: { name: string; src?: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase('pt-BR')).join('') || 'AA';

  return <span role="img" aria-label={`${name || 'Perfil'}: foto de perfil`} className={`relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-soft text-caption font-semibold text-brand-ink ${className}`}>
    {src && !failed ? <Image src={src} alt="" width={40} height={40} unoptimized onError={() => setFailed(true)} className="absolute inset-0 size-full object-cover" /> : initials}
  </span>;
}
