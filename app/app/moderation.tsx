/**
 * Cola de reportes para moderadores y admins globales.
 */
import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { Body, Button, Centered, ErrorBanner, Screen, Title } from '@/components/ui';
import { fonts, spacing, useTheme } from '@/theme';
import {
  errorMessage,
  useModDeleteMessage,
  useReportedMessage,
  useReports,
  useResolveReport,
  type ReportWithMeta,
} from '@/features/community/hooks';
import type { ReportStatus } from '@/lib/types';

type StatusFilter = ReportStatus | 'all';

const STATUS_LABELS: Record<StatusFilter, string> = {
  open: 'Abiertos',
  resolved: 'Resueltos',
  dismissed: 'Descartados',
  all: 'Todos',
};

const STATUS_BADGE: Record<ReportStatus, string> = {
  open: 'Abierto',
  resolved: 'Resuelto',
  dismissed: 'Descartado',
};

function ReportedMessagePreview({ messageId }: { messageId: string }) {
  const t = useTheme();
  const message = useReportedMessage(messageId);
  if (message.isLoading) return <ActivityIndicator color={t.colors.primary} />;
  if (message.isError || !message.data) {
    return (
      <Body muted style={{ fontStyle: 'italic' }}>
        Mensaje no accesible (eliminado o fuera de tu alcance).
      </Body>
    );
  }
  if (message.data.deleted_at) {
    return (
      <Body muted style={{ fontStyle: 'italic' }}>
        Mensaje ya eliminado.
      </Body>
    );
  }
  return (
    <Body numberOfLines={3} style={{ fontStyle: 'italic' }}>
      “{message.data.body ?? '(sin texto)'}”
    </Body>
  );
}

function ReportCard({
  report,
  onError,
}: {
  report: ReportWithMeta;
  onError: (msg: string) => void;
}) {
  const t = useTheme();
  const router = useRouter();
  const resolve = useResolveReport();
  const deleteMessage = useModDeleteMessage();
  const isOpen = report.status === 'open';

  return (
    <View
      style={{
        backgroundColor: t.colors.surface,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: t.colors.border,
        padding: spacing(4),
        gap: spacing(2.5),
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Body muted style={{ fontSize: 13 }}>
          {report.reporter
            ? `Reportado por @${report.reporter.username}`
            : 'Reportante desconocido'}
        </Body>
        <Text
          style={{
            fontFamily: fonts.bodyMedium,
            fontSize: 12,
            color: report.status === 'open' ? t.colors.accent : t.colors.textMuted,
          }}
        >
          {STATUS_BADGE[report.status]}
        </Text>
      </View>

      <Body style={{ fontFamily: fonts.bodyMedium }}>{report.reason}</Body>

      {report.target_user ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Ver perfil de ${report.target_user.display_name}`}
          onPress={() => router.push(`/user/${report.target_user?.id}`)}
        >
          <Body muted style={{ fontSize: 13 }}>
            Usuario reportado:{' '}
            <Text style={{ color: t.colors.primary }}>@{report.target_user.username}</Text>
          </Body>
        </Pressable>
      ) : null}

      {report.message_id ? (
        <View
          style={{
            backgroundColor: t.colors.surfaceHigh,
            borderRadius: 10,
            padding: spacing(3),
          }}
        >
          <ReportedMessagePreview messageId={report.message_id} />
        </View>
      ) : null}

      <Body muted style={{ fontSize: 12 }}>
        Hace {formatDistanceToNow(new Date(report.created_at), { locale: es })}
        {report.resolved_at
          ? ` · cerrado ${formatDistanceToNow(new Date(report.resolved_at), { addSuffix: true, locale: es })}`
          : ''}
      </Body>

      {isOpen ? (
        <View style={{ gap: spacing(2) }}>
          {report.message_id ? (
            <Button
              label="Eliminar mensaje"
              variant="danger"
              loading={deleteMessage.isPending}
              onPress={() =>
                deleteMessage.mutate(report.message_id as string, {
                  onError: (err) => onError(errorMessage(err)),
                })
              }
            />
          ) : null}
          <View style={{ flexDirection: 'row', gap: spacing(2) }}>
            <Button
              label="Resolver"
              variant="secondary"
              loading={resolve.isPending && resolve.variables?.status === 'resolved'}
              onPress={() =>
                resolve.mutate(
                  { reportId: report.id, status: 'resolved' },
                  { onError: (err) => onError(errorMessage(err)) }
                )
              }
              style={{ flex: 1, minHeight: 42, paddingVertical: 8 }}
            />
            <Button
              label="Descartar"
              variant="ghost"
              loading={resolve.isPending && resolve.variables?.status === 'dismissed'}
              onPress={() =>
                resolve.mutate(
                  { reportId: report.id, status: 'dismissed' },
                  { onError: (err) => onError(errorMessage(err)) }
                )
              }
              style={{ flex: 1, minHeight: 42, paddingVertical: 8 }}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

export default function ModerationScreen() {
  const t = useTheme();
  const [status, setStatus] = useState<StatusFilter>('open');
  const reports = useReports(status);
  const [actionError, setActionError] = useState<string | null>(null);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Moderación' }} />

      <View
        style={{
          flexDirection: 'row',
          gap: spacing(2),
          paddingHorizontal: spacing(4),
          paddingTop: spacing(3),
        }}
      >
        {(Object.keys(STATUS_LABELS) as StatusFilter[]).map((s) => {
          const active = status === s;
          return (
            <Pressable
              key={s}
              accessibilityRole="button"
              accessibilityLabel={`Filtrar reportes: ${STATUS_LABELS[s]}`}
              onPress={() => setStatus(s)}
              style={{
                backgroundColor: active ? t.colors.primary : t.colors.surfaceHigh,
                borderRadius: 999,
                paddingHorizontal: spacing(3),
                paddingVertical: spacing(1.5),
              }}
            >
              <Text
                style={{
                  fontFamily: fonts.bodyMedium,
                  fontSize: 12,
                  color: active ? '#0E1116' : t.colors.text,
                }}
              >
                {STATUS_LABELS[s]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {actionError ? <ErrorBanner message={actionError} /> : null}

      {reports.isLoading ? (
        <Centered>
          <ActivityIndicator color={t.colors.primary} />
          <Body muted>Cargando reportes…</Body>
        </Centered>
      ) : reports.isError ? (
        <ErrorBanner
          message={`No pudimos cargar los reportes: ${errorMessage(reports.error)}`}
          onRetry={() => reports.refetch()}
        />
      ) : (
        <FlatList
          data={reports.data ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: spacing(4), gap: spacing(3) }}
          ListEmptyComponent={
            <Centered>
              <Title style={{ fontSize: 18 }}>Sin reportes</Title>
              <Body muted style={{ textAlign: 'center' }}>
                {status === 'open'
                  ? 'No hay reportes abiertos. La comunidad está tranquila.'
                  : `No hay reportes en estado "${STATUS_LABELS[status].toLowerCase()}".`}
              </Body>
            </Centered>
          }
          renderItem={({ item }) => (
            <ReportCard
              report={item}
              onError={(msg) => setActionError(msg)}
            />
          )}
        />
      )}
    </Screen>
  );
}
