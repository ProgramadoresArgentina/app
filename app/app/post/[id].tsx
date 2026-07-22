/**
 * Lectora de un post (tipo Medium): portada, título, cuerpo renderizado y,
 * si sos admin, acciones de gestión (editar, publicar/despublicar,
 * notificar, eliminar).
 */
import React, { useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, View, useWindowDimensions } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { format, formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import RenderHTML from 'react-native-render-html';

import { Body, Button, Centered, ErrorBanner, Title } from '@/components/ui';
import { BackButton } from '@/components/PageHeader';
import { fonts, spacing, useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import { useMediaUrl } from '@/lib/media';
import { errorMessage } from '@/features/community/hooks';
import {
  useDeletePost,
  useNotifyPost,
  usePost,
  useSetPostPublished,
} from '@/features/posts/hooks';

export default function PostDetailScreen() {
  const t = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const profile = useSession((s) => s.profile);

  const post = usePost(id);
  const cover = useMediaUrl(post.data?.cover_key);
  const setPublished = useSetPostPublished(id ?? '');
  const notify = useNotifyPost();
  const deletePost = useDeletePost();

  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notifyDone, setNotifyDone] = useState<number | null>(null);

  const data = post.data;
  const isAdmin = !!profile?.is_global_admin;
  const isDraft = !!data && !data.published_at;

  const handleNotify = () => {
    if (!data) return;
    setActionError(null);
    setNotifyDone(null);
    notify.mutate(data.id, {
      onSuccess: (res) => setNotifyDone(res.sent),
      onError: (err) => setActionError(errorMessage(err)),
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <BackButton onPress={() => router.back()} />
      {post.isLoading ? (
        <Centered>
          <ActivityIndicator color={t.colors.primary} />
          <Body muted>Cargando artículo…</Body>
        </Centered>
      ) : post.isError || !data ? (
        <ErrorBanner
          message={`No pudimos cargar el artículo: ${post.error ? errorMessage(post.error) : ''}`}
          onRetry={() => post.refetch()}
        />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: spacing(10) }}>
          {cover.url ? (
            <Image source={{ uri: cover.url }} style={{ width: '100%', height: 240 }} contentFit="cover" />
          ) : (
            <View style={{ width: '100%', height: 80 }} />
          )}

          <View style={{ padding: spacing(5), gap: spacing(4) }}>
            {actionError ? <ErrorBanner message={actionError} /> : null}
            {isDraft ? (
              <View style={{ backgroundColor: t.colors.surfaceHigh, borderRadius: 12, padding: spacing(3) }}>
                <Body muted>Borrador: solo lo ves vos porque sos admin.</Body>
              </View>
            ) : null}

            <Title style={{ fontSize: 26, lineHeight: 32 }}>{data.title}</Title>
            <Body muted style={{ fontSize: 13 }}>
              {data.published_at
                ? `Publicado ${formatDistanceToNow(new Date(data.published_at), { addSuffix: true, locale: es })} (${format(new Date(data.published_at), "d 'de' MMMM yyyy", { locale: es })})`
                : `Borrador creado ${formatDistanceToNow(new Date(data.created_at), { addSuffix: true, locale: es })}`}
            </Body>

            <RenderHTML
              contentWidth={width - spacing(10)}
              source={{ html: data.body_html || '<p></p>' }}
              baseStyle={{ color: t.colors.text, fontFamily: fonts.body, fontSize: 16, lineHeight: 24 }}
              tagsStyles={{
                h1: { fontFamily: fonts.display, color: t.colors.text, fontSize: 22, marginTop: spacing(4) },
                h2: { fontFamily: fonts.display, color: t.colors.text, fontSize: 19, marginTop: spacing(3) },
                blockquote: {
                  borderLeftWidth: 3,
                  borderLeftColor: t.colors.primary,
                  paddingLeft: spacing(3),
                  color: t.colors.textMuted,
                  fontStyle: 'italic',
                },
                a: { color: t.colors.primary },
                img: { borderRadius: 12 },
              }}
              renderersProps={{
                a: { onPress: (_event, href) => void Linking.openURL(href) },
              }}
            />

            {isAdmin ? (
              <View style={{ gap: spacing(3), marginTop: spacing(4), borderTopWidth: 1, borderTopColor: t.colors.border, paddingTop: spacing(4) }}>
                <Body muted style={{ fontFamily: fonts.bodyMedium, fontSize: 13 }}>Gestión (admin)</Body>

                <View style={{ flexDirection: 'row', gap: spacing(3) }}>
                  <Button
                    label="Editar"
                    variant="secondary"
                    onPress={() => router.push({ pathname: '/post/[id]/edit', params: { id: data.id } })}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label={data.published_at ? 'Pasar a borrador' : 'Publicar'}
                    variant="secondary"
                    loading={setPublished.isPending}
                    onPress={() =>
                      setPublished.mutate(!data.published_at, {
                        onError: (err) => setActionError(errorMessage(err)),
                      })
                    }
                    style={{ flex: 1 }}
                  />
                </View>

                {data.published_at ? (
                  <View style={{ gap: spacing(2) }}>
                    <Button
                      label={notify.isPending ? 'Enviando…' : 'Enviar como notificación'}
                      onPress={handleNotify}
                      loading={notify.isPending}
                    />
                    {notifyDone !== null ? (
                      <Body muted style={{ fontSize: 12.5, textAlign: 'center' }}>
                        Notificación enviada a {notifyDone} dispositivos.
                      </Body>
                    ) : data.notified_at ? (
                      <Body muted style={{ fontSize: 12.5, textAlign: 'center' }}>
                        Ya se notificó {formatDistanceToNow(new Date(data.notified_at), { addSuffix: true, locale: es })}.
                      </Body>
                    ) : null}
                  </View>
                ) : null}

                {confirmDelete ? (
                  <View style={{ gap: spacing(2) }}>
                    <Body muted style={{ textAlign: 'center' }}>¿Seguro que querés eliminar este artículo?</Body>
                    <View style={{ flexDirection: 'row', gap: spacing(3) }}>
                      <Button label="Cancelar" variant="secondary" onPress={() => setConfirmDelete(false)} style={{ flex: 1 }} />
                      <Button
                        label="Sí, eliminar"
                        variant="danger"
                        loading={deletePost.isPending}
                        onPress={() =>
                          deletePost.mutate(data.id, {
                            onSuccess: () => router.back(),
                            onError: (err) => setActionError(errorMessage(err)),
                          })
                        }
                        style={{ flex: 1 }}
                      />
                    </View>
                  </View>
                ) : (
                  <Button label="Eliminar artículo" variant="ghost" onPress={() => setConfirmDelete(true)} />
                )}
              </View>
            ) : null}
          </View>
        </ScrollView>
      )}
    </View>
  );
}
