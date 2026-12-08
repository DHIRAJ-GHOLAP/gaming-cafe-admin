/**
 * Click-to-send WhatsApp helpers.
 * Uses wa.me deep links so no API credentials are required; staff tap the link
 * and WhatsApp opens with the message prefilled.
 */

export function normalizePhoneForWhatsApp(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppLink(phone: string, message: string): string {
  return `https://wa.me/${normalizePhoneForWhatsApp(phone)}?text=${encodeURIComponent(
    message
  )}`;
}

export function formatSlotTime(iso: string, timeZone = 'en-IN'): string {
  return new Date(iso).toLocaleTimeString(timeZone, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatSlotDate(iso: string, timeZone = 'en-IN'): string {
  return new Date(iso).toLocaleDateString(timeZone, {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
}
