/**
 * Detalle de una oferta de trabajo.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, Share, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { format, formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { Body, Button, Centered, ErrorBanner, Screen, Tag, Title } from '@/components/ui';
import { fonts, spacing, useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import {
  errorMessage,
  MODALITY_LABELS,
  SENIORITY_LABELS,
  useDeactivateJob,
  useJob,
} from '@/features/community/hooks';
import type { Job } from '@/lib/types';

function jobShareText(job: Job): string {
  const lines = [
    `💼 ${job.title} — ${job.company}`,
    `${SENIORITY_LABELS[job.seniority]} · ${MODALITY_LABELS[job.modality]}${job.location ? ` · ${job.location}` : ''}`,
  ];
  if (job.salary_range) lines.push(`💰 ${job.salary_range}`);
  lines.push(`paapp://job/${job.id}`);
  return lines.join('\n');
}

export default function JobDetailScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const profile = useSession((s) => s.profile);
  const job = useJob(id);
  const deactivate = useDeactivateJob();
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  const apply = async (j: Job) => {
    setActionError(null);
    const url = j.apply_url ?? (j.apply_email ? `mailto:${j.apply_email}?subject=${encodeURIComponent(`Postulación: ${j.title}`)}` : null);
    if (!url) {
      setActionError('Esta oferta no tiene un medio de postulación configurado.');
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      setActionError('No pudimos abrir el enlace de postulación.');
    }
  };

  const shareOutside = async (j: Job) => {
    setActionError(null);
    try {
      await Share.share({ message: jobShareText(j) });
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const data: Job | undefined = job.data;
  const canDeactivate =
    !!data && data.is_active && (profile?.is_global_admin || profile?.id === data.posted_by);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Oferta' }} />
      {job.isLoading ? (
        <Centered>
          <ActivityIndicator color={t.colors.primary} />
          <Body muted>Cargando oferta…</Body>
        </Centered>
      ) : job.isError ? (
        <ErrorBanner
          message={`No pudimos cargar la oferta: ${errorMessage(job.error)}`}
          onRetry={() => job.refetch()}
        />
      ) : data ? (
        <ScrollView contentContainerStyle={{ padding: spacing(5), gap: spacing(4) }}>
          {actionError ? <ErrorBanner message={actionError} /> : null}
          {!data.is_active ? (
            <View
              style={{
                backgroundColor: t.colors.surfaceHigh,
                borderRadius: 12,
                padding: spacing(3),
              }}
            >
              <Body muted>Esta oferta ya no está activa.</Body>
            </View>
          ) : null}

          <View style={{ gap: spacing(1) }}>
            <Title>{data.title}</Title>
            <Body muted style={{ fontSize: 17 }}>
              {data.company}
            </Body>
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) }}>
            <Tag label={SENIORITY_LABELS[data.seniority]} />
            <Tag label={MODALITY_LABELS[data.modality]} />
            {data.location ? <Tag label={data.location} /> : null}
          </View>

          {data.stack.length > 0 ? (
            <View style={{ gap: spacing(2) }}>
              <Body muted style={{ fontFamily: fonts.bodyMedium, fontSize: 13 }}>
                Stack
              </Body>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1.5) }}>
                {data.stack.map((s) => (
                  <Tag key={s} label={s} />
                ))}
              </View>
            </View>
          ) : null}

          {data.salary_range ? (
            <View style={{ gap: spacing(1) }}>
              <Body muted style={{ fontFamily: fonts.bodyMedium, fontSize: 13 }}>
                Salario
              </Body>
              <Body>{data.salary_range}</Body>
            </View>
          ) : null}

          <View style={{ gap: spacing(1) }}>
            <Body muted style={{ fontFamily: fonts.bodyMedium, fontSize: 13 }}>
              Descripción
            </Body>
            <Body style={{ lineHeight: 22 }}>{data.description}</Body>
          </View>

          <Body muted style={{ fontSize: 13 }}>
            Publicada {formatDistanceToNow(new Date(data.created_at), { addSuffix: true, locale: es })}{' '}
            ({format(new Date(data.created_at), "d 'de' MMMM yyyy", { locale: es })})
          </Body>

          <View style={{ gap: spacing(3), marginTop: spacing(2) }}>
            {data.is_active ? (
              <Button label="Postularme" onPress={() => apply(data)} />
            ) : null}
            <Button label="Compartir" variant="secondary" onPress={() => shareOutside(data)} />
            {canDeactivate ? (
              confirmDeactivate ? (
                <View style={{ gap: spacing(2) }}>
                  <Body muted style={{ textAlign: 'center' }}>
                    ¿Seguro que querés desactivar esta oferta?
                  </Body>
                  <View style={{ flexDirection: 'row', gap: spacing(3) }}>
                    <Button
                      label="Cancelar"
                      variant="secondary"
                      onPress={() => setConfirmDeactivate(false)}
                      style={{ flex: 1 }}
                    />
                    <Button
                      label="Sí, desactivar"
                      variant="danger"
                      loading={deactivate.isPending}
                      onPress={() =>
                        deactivate.mutate(data.id, {
                          onSuccess: () => setConfirmDeactivate(false),
                          onError: (err) => setActionError(errorMessage(err)),
                        })
                      }
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ) : (
                <Button
                  label="Desactivar oferta"
                  variant="ghost"
                  onPress={() => setConfirmDeactivate(true)}
                />
              )
            ) : null}
          </View>

        </ScrollView>
      ) : null}
    </Screen>
  );
}
