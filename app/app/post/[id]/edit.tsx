/**
 * Edición de un post existente (solo admins globales).
 */
import React from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Centered, ErrorBanner, Screen, Title } from '@/components/ui';
import { PageHeader } from '@/components/PageHeader';
import { useSession } from '@/stores/session';
import { errorMessage } from '@/features/community/hooks';
import { usePost, useUpdatePost } from '@/features/posts/hooks';
import { PostEditor } from '@/features/posts/components/PostEditor';
import { ArticleSkeleton } from '@/components/Skeletons';

export default function EditPostScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const profile = useSession((s) => s.profile);
  const post = usePost(id);
  const updatePost = useUpdatePost(id ?? '');

  if (!profile?.is_global_admin) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: false }} />
        <PageHeader onBack={() => router.back()} />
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
          <PageHeader onBack={() => router.back()} />
          <ArticleSkeleton />
        </>
      ) : post.isError || !post.data ? (
        <>
          <PageHeader onBack={() => router.back()} />
          <ErrorBanner message="No pudimos cargar el post." onRetry={() => post.refetch()} />
        </>
      ) : (
        <>
          <PageHeader title="Editar post" onBack={() => router.back()} />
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
