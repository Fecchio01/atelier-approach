const genericNameParts = new Set([
  'auto', 'automotiva', 'automotivo', 'automotivas', 'automotivos', 'automecanica',
  'centro', 'estetica', 'mecanica', 'mecanico', 'oficina', 'pecas', 'servico', 'servicos'
]);

export function getCompanyInitials(name: string) {
  const words = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
  const distinctWords = words.filter((word) => !genericNameParts.has(word.toLowerCase()));
  const selectedWords = (distinctWords.length ? distinctWords : words).slice(0, 2);
  return selectedWords.map((word) => word[0].toLocaleUpperCase('pt-BR')).join('') || 'EM';
}

/** A small square with the initials: it is shown as a thumbnail, on black and on white. */
export function getCompanyBrandImage(name: string) {
  const initials = escapeXml(getCompanyInitials(name));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" fill="#55555c"/><text x="48" y="61" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="36" font-weight="700">${initials}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function escapeXml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
