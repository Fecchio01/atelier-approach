'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { themeCookie, type Theme } from '@/lib/theme';
import { Group, Row } from './ui';
import { SegmentedControl } from './ui/segmented-control';

const options = [
  { value: 'auto', label: 'Automático' },
  { value: 'dark', label: 'Preto' },
  { value: 'light', label: 'Claro' }
] as const;

export function AppearanceSettings({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const router = useRouter();

  function choose(next: Theme) {
    setTheme(next);
    // Kept on this device for a year; the server reads it to paint the first frame.
    document.cookie = `${themeCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.documentElement.dataset.theme = next;
    // Brings the browser bar colour in step.
    router.refresh();
  }

  return <Group title="Aparência" footer="Vale neste aparelho. Algumas telas ainda ficam pretas enquanto são atualizadas.">
    <Row className="flex-wrap justify-between">
      <span className="text-body text-ink">Tema</span>
      <SegmentedControl label="Tema" options={options} value={theme} onChange={choose} />
    </Row>
  </Group>;
}
