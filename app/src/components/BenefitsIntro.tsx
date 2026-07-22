/**
 * Carrusel "por qué esta app": el problema (WhatsApp/Discord/Telegram no
 * andaban), la solución (open source + notificaciones) y qué vas a
 * encontrar (posts, becas, eventos, empleos, comunidad). Se usa como los
 * primeros pasos del onboarding y también como pantalla revisitable desde
 * Ajustes ("Beneficios").
 */
import React, { useRef, useState } from 'react';
import { Dimensions, NativeScrollEvent, NativeSyntheticEvent, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Button } from '@/components/ui';
import { fonts, softUI, spacing, useTheme } from '@/theme';

const { width: SCREEN_W } = Dimensions.get('window');

type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];

interface Feature {
  icon: IoniconsName;
  label: string;
}

interface Slide {
  icon?: IoniconsName;
  title: string;
  body?: string;
  features?: Feature[];
}

const SLIDES: Slide[] = [
  {
    icon: 'sad-outline',
    title: 'El problema',
    body:
      'Los grupos de WhatsApp de la comunidad se llenaron. Cuando no, la info se pierde entre memes y mensajes random. Discord y Telegram se probaron — la gente se sumaba, pero nadie volvía. Terminaban siendo chats vacíos.',
  },
  {
    icon: 'code-slash-outline',
    title: 'Por qué esta app',
    body:
      'Programadores Argentina es open source: cualquiera puede colaborar a construirla. Y a diferencia de un grupo de chat, las notificaciones te avisan cuando hay algo que te importa — no tenés que estar scrolleando para no perderte nada.',
  },
  {
    title: 'Qué vas a encontrar',
    features: [
      { icon: 'newspaper-outline', label: 'Posts y noticias IT en tiempo real' },
      { icon: 'school-outline', label: 'Becas y cursos' },
      { icon: 'calendar-outline', label: 'Eventos IT en Argentina' },
      { icon: 'briefcase-outline', label: 'Empleos filtrados para vos' },
      { icon: 'people-outline', label: 'Chats y comunidad' },
    ],
  },
];

function FeatureRow({ icon, label }: Feature) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(3), width: '100%' }}>
      <View style={{
        width: 40, height: 40, borderRadius: 12,
        backgroundColor: `${softUI.accent}1F`,
        alignItems: 'center', justifyContent: 'center',
      }}>
        <Ionicons name={icon} size={19} color={softUI.accent} />
      </View>
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 15, color: t.colors.text, flex: 1 }}>
        {label}
      </Text>
    </View>
  );
}

function SlideView({ slide }: { slide: Slide }) {
  const t = useTheme();
  return (
    <View style={{ width: SCREEN_W, paddingHorizontal: spacing(7), alignItems: 'center', gap: spacing(5) }}>
      {slide.icon ? (
        <View style={{
          width: 88, height: 88, borderRadius: 44,
          backgroundColor: `${softUI.accent}1F`,
          alignItems: 'center', justifyContent: 'center',
        }}>
          <Ionicons name={slide.icon} size={40} color={softUI.accent} />
        </View>
      ) : null}
      <Text style={{ fontFamily: fonts.display, fontSize: 24, color: t.colors.text, textAlign: 'center' }}>
        {slide.title}
      </Text>
      {slide.body ? (
        <Text style={{ fontFamily: fonts.body, fontSize: 15.5, lineHeight: 23, color: t.colors.textMuted, textAlign: 'center' }}>
          {slide.body}
        </Text>
      ) : null}
      {slide.features ? (
        <View style={{ gap: spacing(4), width: '100%', marginTop: spacing(2) }}>
          {slide.features.map((f) => (
            <FeatureRow key={f.label} icon={f.icon} label={f.label} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function BenefitsIntro({
  onDone,
  doneLabel = 'Empezar',
}: {
  onDone: () => void;
  doneLabel?: string;
}) {
  const t = useTheme();
  const scrollRef = useRef<ScrollView>(null);
  const [index, setIndex] = useState(0);
  const isLast = index === SLIDES.length - 1;

  const goTo = (i: number) => {
    scrollRef.current?.scrollTo({ x: i * SCREEN_W, animated: true });
    setIndex(i);
  };

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / SCREEN_W);
    setIndex(i);
  };

  return (
    <View style={{ flex: 1, justifyContent: 'space-between' }}>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ paddingVertical: spacing(8) }}
      >
        {SLIDES.map((slide) => (
          <SlideView key={slide.title} slide={slide} />
        ))}
      </ScrollView>

      <View style={{ gap: spacing(5), paddingHorizontal: spacing(7), paddingBottom: spacing(6) }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing(2) }}>
          {SLIDES.map((slide, i) => (
            <View
              key={slide.title}
              style={{
                width: i === index ? 20 : 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: i === index ? softUI.accent : t.colors.surfaceHigh,
              }}
            />
          ))}
        </View>
        <Button
          label={isLast ? doneLabel : 'Siguiente'}
          onPress={() => (isLast ? onDone() : goTo(index + 1))}
        />
      </View>
    </View>
  );
}
