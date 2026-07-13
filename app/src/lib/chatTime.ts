/**
 * Formateador de timestamps al estilo WhatsApp.
 * - Hoy: "HH:mm"  (estático, no necesita timer)
 * - Ayer: "Ayer"
 * - Esta semana (≤6 días): nombre corto del día ("lun", "mar"…)
 * - Más viejo: "dd/MM/yy"
 *
 * Al ser casi siempre estático, los previews no "se congelan".
 * El único borde que necesita re-render es la medianoche (Hoy → Ayer).
 */
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

export function formatChatTime(dateISO: string): string {
  const date = new Date(dateISO);
  const now = new Date();

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((startOfToday.getTime() - startOfDate.getTime()) / 86_400_000);

  if (diffDays === 0) return format(date, 'HH:mm');
  if (diffDays === 1) return 'Ayer';
  if (diffDays <= 3) return `hace ${diffDays} días`;
  return format(date, 'dd/MM/yy');
}

/**
 * Calcula en cuántos ms cambia el formato del timestamp dado.
 * Permite programar el próximo re-render exactamente cuando hace falta.
 */
export function msUntilNextChange(dateISO: string): number {
  const date = new Date(dateISO);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());

  if (startOfDate >= startOfToday) {
    // Hoy → mañana se convierte en "Ayer": esperar hasta medianoche
    const midnight = new Date(startOfToday.getTime() + 86_400_000);
    return midnight.getTime() - now.getTime();
  }
  // "Ayer" → nombre del día: medianoche del día siguiente
  const nextMidnight = new Date(startOfToday.getTime() + 86_400_000);
  return nextMidnight.getTime() - now.getTime();
}
