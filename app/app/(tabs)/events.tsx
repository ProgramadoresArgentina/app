/**
 * Tab "Eventos": reemplaza a la vieja pestaña de Espacios. Es la raíz del
 * tab (sin botón de volver); el contenido está en EventsScreen, compartido
 * con la ruta pusheada app/events/index.tsx para deep links.
 */
import React from 'react';
import { EventsScreen } from '@/features/events/components/EventsScreen';

export default function EventsTab() {
  return <EventsScreen />;
}
