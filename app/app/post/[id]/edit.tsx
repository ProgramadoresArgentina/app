/**
 * Edición de un post existente (solo admins globales).
 */
import React from 'react';
import { ActivityIndicator } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Body, Button, Centered, ErrorBanner, Screen, Title } from '@/components/ui';
import { BackButton } from '@/components/PageHeader';
import { useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import { errorMessage } from '@/features/community/hooks';
import { usePost, useUpdatePost } from '@/features/posts/hooks';
import { PostEditor } from '@/features/posts/components/PostEditor';

export default function EditPostScreen() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const profile = useSession((s) => s.profile);
  const post = usePost(id);
  const updatePost = useUpdatePost(id ?? '');

  if (!profile?.is_global_admin) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: false }} />
        <BackButton onPress={() => router.back()} />
        <Centered>
          <Title style={{ fontSize: 20 }}>Solo para administradores</Title>
          <Button label="Volver" variant="secondary" onPress={() => router.back()} />
        </Centered>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false }} />
      {post.isLoading ? (
        <>
          <BackButton onPress={() => router.back()} />
          <Centered>
            <ActivityIndicator color={t.colors.primary} />
            <Body muted>Cargando…</Body>
          </Centered>
        </>
      ) : post.isError || !post.data ? (
        <>
          <BackButton onPress={() => router.back()} />
          <ErrorBanner message="No pudimos cargar el post." onRetry={() => post.refetch()} />
        </>
      ) : (
        <>
          <BackButton onPress={() => router.back()} bottomOffset={96} />
          <PostEditor
            initialTitle={post.data.title}
            initialBodyHtml={post.data.body_html}
            initialCoverKey={post.data.cover_key}
            primaryLabel="Guardar cambios"
            saving={updatePost.isPending}
            onSubmit={(input) =>
              updatePost.mutate(input, {
                onSuccess: () => router.back(),
                onError: () => undefined,
              })
            }
            error={updatePost.isError ? errorMessage(updatePost.error) : null}
          />
        </>
      )}
    </Screen>
  );
}
