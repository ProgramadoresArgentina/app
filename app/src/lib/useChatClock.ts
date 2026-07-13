/**
 * Hook singleton: un solo timer para toda la pantalla de chats.
 * Se despierta exactamente a medianoche para actualizar los timestamps
 * de "Hoy → Ayer". Imperceptible para el usuario.
 */
import { useEffect, useState } from 'react';

let globalTick = 0;
const listeners = new Set<() => void>();

function notify() {
  globalTick++;
  listeners.forEach((fn) => fn());
}

let timer: ReturnType<typeof setTimeout> | null = null;

function scheduleNextTick() {
  if (timer) clearTimeout(timer);
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const msToMidnight = midnight.getTime() - now.getTime();
  // Re-render a medianoche + 1s para asegurar que la fecha cambió
  timer = setTimeout(() => {
    notify();
    scheduleNextTick(); // siguiente medianoche
  }, msToMidnight + 1000);
}

// Inicia el timer global al importar el módulo
scheduleNextTick();

export function useChatClock(): number {
  const [tick, setTick] = useState(globalTick);

  useEffect(() => {
    const cb = () => setTick((t) => t + 1);
    listeners.add(cb);
    return () => { listeners.delete(cb); };
  }, []);

  return tick;
}
