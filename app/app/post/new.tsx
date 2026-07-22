/**
 * Creación de un post (solo admins globales).
 */
import React from 'react';
import { Stack, useRouter } from 'expo-router';
import { Body, Button, Centered, Screen, Title } from '@/components/ui';
import { BackButton } from '@/components/PageHeader';
import { useSession } from '@/stores/session';
import { errorMessage } from '@/features/community/hooks';
import { useCreatePost } from '@/features/posts/hooks';
import { PostEditor } from '@/features/posts/components/PostEditor';

export default function NewPostScreen() {
  const router = useRouter();
  const profile = useSession((s) => s.profile);
  const createPost = useCreatePost();

  if (!profile?.is_global_admin) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: false }} />
        <BackButton onPress={() => router.back()} />
        <Centered>
          <Title style={{ fontSize: 20 }}>Solo para administradores</Title>
          <Body muted style={{ textAlign: 'center' }}>
            Escribir posts está reservado al equipo de Programadores Argentina.
          </Body>
        </Centered>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false }} />
      <BackButton onPress={() => router.back()} bottomOffset={96} />
      <PostEditor
        primaryLabel="Publicar"
        saving={createPost.isPending && createPost.variables?.publish === true}
        onSubmit={(input) =>
          createPost.mutate(
            { ...input, publish: true },
            {
              onSuccess: (post) => router.replace({ pathname: '/post/[id]', params: { id: post.id } }),
              onError: () => undefined,
            }
          )
        }
        secondaryLabel="Guardar borrador"
        savingSecondary={createPost.isPending && createPost.variables?.publish === false}
        onSecondary={(input) =>
          createPost.mutate(
            { ...input, publish: false },
            {
              onSuccess: (post) => router.replace({ pathname: '/post/[id]', params: { id: post.id } }),
              onError: () => undefined,
            }
          )
        }
        error={createPost.isError ? errorMessage(createPost.error) : null}
      />
    </Screen>
  );
}
