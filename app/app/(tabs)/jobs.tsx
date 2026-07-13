/**
 * Bolsa de trabajo: feed de ofertas activas con filtros y paginación.
 */
import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { Body, Button, Centered, ErrorBanner, Input, Tag, Title } from '@/components/ui';
import { PageHeader } from '@/components/PageHeader';
import { fonts, spacing, useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import {
  errorMessage,
  JOBS_PAGE_SIZE,
  MODALITY_LABELS,
  SENIORITY_LABELS,
  useJobs,
  type JobFilters,
} from '@/features/community/hooks';
import type { Job, JobModality, JobSeniority } from '@/lib/types';

const SENIORITIES = Object.keys(SENIORITY_LABELS) as JobSeniority[];
const MODALITIES = Object.keys(MODALITY_LABELS) as JobModality[];

function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Filtro ${label}`}
      onPress={onPress}
      style={{
        backgroundColor: active ? t.colors.primary : t.colors.surfaceHigh,
        borderRadius: 999,
        paddingHorizontal: spacing(3.5),
        paddingVertical: spacing(1.5),
      }}
    >
      <Text
        style={{
          fontFamily: fonts.bodyMedium,
          fontSize: 13,
          color: active ? '#0E1116' : t.colors.text,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function JobCard({ job, onPress }: { job: Job; onPress: () => void }) {
  const t = useTheme();
  const age = formatDistanceToNow(new Date(job.created_at), { addSuffix: true, locale: es });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Oferta: ${job.title} en ${job.company}`}
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: t.colors.surface,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: t.colors.border,
        padding: spacing(4),
        gap: spacing(2),
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Text style={{ fontFamily: fonts.displayMedium, fontSize: 17, color: t.colors.text }}>
        {job.title}
      </Text>
      <Body muted>{job.company}</Body>
      {job.stack.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1.5) }}>
          {job.stack.slice(0, 5).map((s) => (
            <Tag key={s} label={s} />
          ))}
        </View>
      ) : null}
      <Body muted style={{ fontSize: 13 }}>
        {SENIORITY_LABELS[job.seniority]} · {MODALITY_LABELS[job.modality]}
        {job.location ? ` · ${job.location}` : ''}
      </Body>
      <Body muted style={{ fontSize: 12 }}>
        Publicada {age}
      </Body>
    </Pressable>
  );
}

export default function JobsScreen() {
  const t = useTheme();
  const router = useRouter();
  const profile = useSession((s) => s.profile);
  const [seniority, setSeniority] = useState<JobSeniority | undefined>(undefined);
  const [modality, setModality] = useState<JobModality | undefined>(undefined);
  const [stackText, setStackText] = useState('');
  const [locationText, setLocationText] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(0);

  const filters: JobFilters = {
    seniority,
    modality,
    stack: stackText.trim() || undefined,
    location: locationText.trim() || undefined,
  };
  const jobs = useJobs(filters, page);

  const resetPage = () => setPage(0);

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <PageHeader title="Empleos" />
      <View
        style={{
          flexDirection: 'row',
          paddingHorizontal: spacing(4),
          paddingTop: spacing(3),
          gap: spacing(2),
        }}
      >
        <Button
          label={showFilters ? 'Ocultar filtros' : 'Filtrar'}
          variant="secondary"
          onPress={() => setShowFilters((v) => !v)}
          style={{ flex: 1, minHeight: 42, paddingVertical: 8 }}
        />
        {profile?.is_global_admin ? (
          <Button
            label="Publicar oferta"
            onPress={() => router.push('/job/new')}
            style={{ flex: 1, minHeight: 42, paddingVertical: 8 }}
          />
        ) : null}
      </View>

      {showFilters ? (
        <View style={{ paddingHorizontal: spacing(4), paddingTop: spacing(3), gap: spacing(3) }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
            <View style={{ flexDirection: 'row', gap: spacing(2) }}>
              {SENIORITIES.map((s) => (
                <FilterChip
                  key={s}
                  label={SENIORITY_LABELS[s]}
                  active={seniority === s}
                  onPress={() => {
                    setSeniority((cur) => (cur === s ? undefined : s));
                    resetPage();
                  }}
                />
              ))}
            </View>
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
            <View style={{ flexDirection: 'row', gap: spacing(2) }}>
              {MODALITIES.map((m) => (
                <FilterChip
                  key={m}
                  label={MODALITY_LABELS[m]}
                  active={modality === m}
                  onPress={() => {
                    setModality((cur) => (cur === m ? undefined : m));
                    resetPage();
                  }}
                />
              ))}
            </View>
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: spacing(2) }}>
            <View style={{ flex: 1 }}>
              <Input
                placeholder="Stack (ej: react)"
                value={stackText}
                onChangeText={(v) => {
                  setStackText(v);
                  resetPage();
                }}
                autoCapitalize="none"
                accessibilityLabel="Filtrar por stack"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                placeholder="Ubicación"
                value={locationText}
                onChangeText={(v) => {
                  setLocationText(v);
                  resetPage();
                }}
                accessibilityLabel="Filtrar por ubicación"
              />
            </View>
          </View>
        </View>
      ) : null}

      {jobs.isError ? (
        <ErrorBanner
          message={`No pudimos cargar las ofertas: ${errorMessage(jobs.error)}`}
          onRetry={() => jobs.refetch()}
        />
      ) : null}

      {jobs.isLoading ? (
        <Centered>
          <ActivityIndicator color={t.colors.primary} />
          <Body muted>Cargando ofertas…</Body>
        </Centered>
      ) : (
        <FlatList
          data={jobs.data?.items ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: spacing(4), gap: spacing(3) }}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (jobs.data?.hasMore && !jobs.isFetching) setPage((p) => p + 1);
          }}
          ListEmptyComponent={
            jobs.isError ? null : (
              <Centered>
                <Title style={{ fontSize: 18 }}>No hay ofertas</Title>
                <Body muted style={{ textAlign: 'center' }}>
                  {seniority || modality || stackText || locationText
                    ? 'No encontramos ofertas con esos filtros. Probá ajustarlos.'
                    : 'Todavía no hay ofertas publicadas. Volvé a pasar pronto.'}
                </Body>
              </Centered>
            )
          }
          ListFooterComponent={
            jobs.isFetching && (jobs.data?.items.length ?? 0) >= JOBS_PAGE_SIZE ? (
              <ActivityIndicator color={t.colors.primary} style={{ marginVertical: spacing(4) }} />
            ) : null
          }
          renderItem={({ item }) => (
            <JobCard job={item} onPress={() => router.push(`/job/${item.id}`)} />
          )}
        />
      )}
    </View>
  );
}
