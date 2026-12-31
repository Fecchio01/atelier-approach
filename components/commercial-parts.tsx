'use client';

import { useState, type ReactNode } from 'react';

import { SegmentedControl } from './ui/segmented-control';

type Part = 'company' | 'brand' | 'services' | 'messages' | 'followUp';

const labels: Record<Part, string> = { company: 'Empresa', brand: 'Marca', services: 'Serviços', messages: 'Mensagens', followUp: 'Retorno' };

/** The commercial settings one part at a time. A part the person may not change is not offered. */
export function CommercialParts(content: Record<Part, ReactNode>) {
  const parts = (Object.keys(labels) as Part[]).filter((part) => content[part]);
  const [chosen, setChosen] = useState<Part>(parts[0]);

  return <div className="space-y-section">
    <SegmentedControl label="Parte das configurações comerciais" options={parts.map((value) => ({ value, label: labels[value] }))} value={chosen} onChange={setChosen} />
    {/* All stay mounted, so switching never throws away what was typed. */}
    {parts.map((part) => <div key={part} hidden={part !== chosen}>{content[part]}</div>)}
  </div>;
}
