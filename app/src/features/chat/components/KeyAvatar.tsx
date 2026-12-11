import React from 'react';

import { Avatar } from '@/components/ui';
import { useMediaUrl } from '@/lib/media';

/** Avatar que resuelve avatar_key (Supabase Storage) a URL firmada. */
export function KeyAvatar({
  name,
  avatarKey,
  size = 44,
}: {
  name: string;
  avatarKey: string | null | undefined;
  size?: number;
}) {
  const { url, isLoading } = useMediaUrl(avatarKey);
  return <Avatar name={name} uri={url} size={size} loading={isLoading} />;
}
