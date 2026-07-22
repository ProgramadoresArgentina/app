import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,
      gcTime: 30 * 60_000,
      retry: 2,
    },
  },
});

/** Claves de query centralizadas para invalidación consistente. */
export const queryKeys = {
  profile: (id: string) => ['profile', id] as const,
  myProfile: ['profile', 'me'] as const,
  chats: ['chats'] as const,
  messages: (conversationId: string) => ['messages', conversationId] as const,
  conversation: (id: string) => ['conversation', id] as const,
  members: (conversationId: string) => ['members', conversationId] as const,
  receipts: (conversationId: string) => ['receipts', conversationId] as const,
  jobs: (filters?: unknown) => (filters ? (['jobs', filters] as const) : (['jobs'] as const)),
  job: (id: string) => ['job', id] as const,
  reports: ['reports'] as const,
  blocked: ['blocked'] as const,
  search: (q: string) => ['search', q] as const,
  mediaUrl: (key: string) => ['mediaUrl', key] as const,
  notifications: ['notifications'] as const,
  posts: ['posts'] as const,
  adminPosts: ['posts', 'admin'] as const,
  post: (id: string) => ['post', id] as const,
};
