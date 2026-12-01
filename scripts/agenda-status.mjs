export const AGENDA_STATUSES = ['FUTURO', 'JÁ DIVULGADO'];

// Only canonicalize explicit aliases. Unknown or contradictory descriptions
// must remain invalid so the independent editorial validator rejects them.
export function normalizeAgendaStatus(status) {
  if (typeof status !== 'string') return status;
  const text = status.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().replace(/\s+/g, ' ').toUpperCase();
  if (/^(?:FUTURO|PREVISTO|PROGRAMADO|AGENDADO|UPCOMING|SCHEDULED)$/.test(text)
    || /^(?:FUTURO|PREVISTO|PROGRAMADO|AGENDADO)\s*[;,:-]\s*(?:AINDA )?NAO (?:DIVULGADO|PUBLICADO)$/.test(text)
    || /^(?:UPCOMING|SCHEDULED)\s*[;,:-]\s*NOT YET RELEASED$/.test(text)) return 'FUTURO';
  if (/^(?:JA DIVULGADO|DIVULGADO|PUBLICADO|RELEASED|REPORTED)$/.test(text)) return 'JÁ DIVULGADO';
  return status;
}
