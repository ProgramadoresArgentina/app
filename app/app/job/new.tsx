/**
 * Publicación de una oferta de trabajo (solo admins globales).
 */
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Body, Button, Centered, ErrorBanner, Input, Screen, Tag, Title } from '@/components/ui';
import { fonts, spacing, useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import {
  errorMessage,
  MODALITY_LABELS,
  SENIORITY_LABELS,
  useCreateJob,
} from '@/features/community/hooks';
import type { JobModality, JobSeniority } from '@/lib/types';

const SENIORITIES = Object.keys(SENIORITY_LABELS) as JobSeniority[];
const MODALITIES = Object.keys(MODALITY_LABELS) as JobModality[];

function OptionChip({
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
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        backgroundColor: active ? t.colors.primary : t.colors.surfaceHigh,
        borderRadius: 999,
        paddingHorizontal: spacing(3.5),
        paddingVertical: spacing(2),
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

function Label({ children }: { children: string }) {
  const t = useTheme();
  return (
    <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.textMuted }}>
      {children}
    </Text>
  );
}

export default function NewJobScreen() {
  const router = useRouter();
  const profile = useSession((s) => s.profile);
  const createJob = useCreateJob();

  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [description, setDescription] = useState('');
  const [seniority, setSeniority] = useState<JobSeniority>('semi_senior');
  const [modality, setModality] = useState<JobModality>('remote');
  const [stackInput, setStackInput] = useState('');
  const [stack, setStack] = useState<string[]>([]);
  const [location, setLocation] = useState('');
  const [salary, setSalary] = useState('');
  const [applyUrl, setApplyUrl] = useState('');
  const [applyEmail, setApplyEmail] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (!profile?.is_global_admin) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Publicar oferta' }} />
        <Centered>
          <Title style={{ fontSize: 20 }}>Solo para administradores</Title>
          <Body muted style={{ textAlign: 'center' }}>
            La publicación de ofertas está reservada al equipo de Programadores Argentina. Si
            querés publicar una búsqueda, escribile a un admin.
          </Body>
          <Button label="Volver" variant="secondary" onPress={() => router.back()} />
        </Centered>
      </Screen>
    );
  }

  const addStackTag = () => {
    const tag = stackInput.trim().toLowerCase();
    if (tag && !stack.includes(tag)) setStack((s) => [...s, tag]);
    setStackInput('');
  };

  const submit = () => {
    setSubmitError(null);
    const errs: Record<string, string> = {};
    if (title.trim().length < 3) errs.title = 'Poné un título descriptivo.';
    if (!company.trim()) errs.company = 'Indicá la empresa.';
    if (description.trim().length < 20) errs.description = 'Contanos un poco más (mínimo 20 caracteres).';
    const url = applyUrl.trim();
    const email = applyEmail.trim();
    if (!url && !email) errs.apply = 'Cargá una URL o un email de postulación.';
    if (url && !/^https?:\/\/.+/.test(url)) errs.apply_url = 'La URL debe empezar con http(s)://';
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errs.apply_email = 'Ese email no parece válido.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    createJob.mutate(
      {
        title: title.trim(),
        company: company.trim(),
        description: description.trim(),
        seniority,
        modality,
        stack,
        location: location.trim() || null,
        salary_range: salary.trim() || null,
        apply_url: url || null,
        apply_email: email || null,
      },
      {
        onSuccess: () => router.back(),
        onError: (err) => setSubmitError(errorMessage(err)),
      }
    );
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Publicar oferta' }} />
      <ScrollView
        contentContainerStyle={{ padding: spacing(5), gap: spacing(4) }}
        keyboardShouldPersistTaps="handled"
      >
        {submitError ? <ErrorBanner message={submitError} /> : null}

        <Input
          label="Título"
          value={title}
          onChangeText={setTitle}
          placeholder="Backend Developer (Node.js)"
          error={errors.title}
          maxLength={120}
        />
        <Input
          label="Empresa"
          value={company}
          onChangeText={setCompany}
          placeholder="Acme S.A."
          error={errors.company}
          maxLength={80}
        />
        <Input
          label="Descripción"
          value={description}
          onChangeText={setDescription}
          placeholder="Responsabilidades, requisitos, beneficios…"
          multiline
          numberOfLines={6}
          style={{ minHeight: 120, textAlignVertical: 'top' }}
          error={errors.description}
        />

        <View style={{ gap: spacing(2) }}>
          <Label>Seniority</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) }}>
            {SENIORITIES.map((s) => (
              <OptionChip
                key={s}
                label={SENIORITY_LABELS[s]}
                active={seniority === s}
                onPress={() => setSeniority(s)}
              />
            ))}
          </View>
        </View>

        <View style={{ gap: spacing(2) }}>
          <Label>Modalidad</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) }}>
            {MODALITIES.map((m) => (
              <OptionChip
                key={m}
                label={MODALITY_LABELS[m]}
                active={modality === m}
                onPress={() => setModality(m)}
              />
            ))}
          </View>
        </View>

        <View style={{ gap: spacing(2) }}>
          <Input
            label="Stack (agregá tecnologías una por una)"
            value={stackInput}
            onChangeText={setStackInput}
            placeholder="react"
            autoCapitalize="none"
            onSubmitEditing={addStackTag}
            returnKeyType="done"
          />
          {stackInput.trim() ? (
            <Button label={`Agregar "${stackInput.trim().toLowerCase()}"`} variant="ghost" onPress={addStackTag} />
          ) : null}
          {stack.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1.5) }}>
              {stack.map((tag) => (
                <Pressable
                  key={tag}
                  accessibilityRole="button"
                  accessibilityLabel={`Quitar ${tag} del stack`}
                  onPress={() => setStack((s) => s.filter((x) => x !== tag))}
                >
                  <Tag label={`${tag} ✕`} />
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        <Input
          label="Ubicación (opcional)"
          value={location}
          onChangeText={setLocation}
          placeholder="CABA / Argentina"
          maxLength={80}
        />
        <Input
          label="Rango salarial (opcional)"
          value={salary}
          onChangeText={setSalary}
          placeholder="USD 2000–3000"
          maxLength={80}
        />
        <Input
          label="URL de postulación"
          value={applyUrl}
          onChangeText={setApplyUrl}
          placeholder="https://empresa.com/jobs/123"
          autoCapitalize="none"
          keyboardType="url"
          error={errors.apply_url ?? errors.apply}
        />
        <Input
          label="Email de postulación"
          value={applyEmail}
          onChangeText={setApplyEmail}
          placeholder="jobs@empresa.com"
          autoCapitalize="none"
          keyboardType="email-address"
          error={errors.apply_email}
        />

        <Button label="Publicá la oferta" onPress={submit} loading={createJob.isPending} />
      </ScrollView>
    </Screen>
  );
}
