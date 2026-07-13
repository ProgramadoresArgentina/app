/**
 * Hooks del área de comunidad: espacios temáticos, bolsa de trabajo,
 * bloqueos, reportes/moderación y perfil. Las pantallas quedan finas;
 * toda la lógica de datos vive acá.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { queryKeys } from '@/lib/queryClient';
import { useSession } from '@/stores/session';
import type {
  Conversation,
  Job,
  JobModality,
  JobSeniority,
  Profile,
  Report,
  ReportStatus,
} from '@/lib/types';

// ════════════════════════════════════════════════════════════════
// Espacios temáticos
// ════════════════════════════════════════════════════════════════

export interface SpaceListItem extends Conversation {
  member_count: number;
}

/** Directorio de espacios públicos con cantidad de miembros. */
export function useSpaces() {
  return useQuery({
    queryKey: queryKeys.spaces,
    queryFn: async (): Promise<SpaceListItem[]> => {
      const { data, error } = await supabase
        .from('conversations')
        .select('*, members:conversation_members(count)')
        .eq('type', 'topic_space')
        .eq('is_public', true)
        .order('created_at', { ascending: true });
      if (error) throw error;
      type Row = Conversation & { members: { count: number }[] };
      return ((data ?? []) as Row[]).map(({ members, ...conv }) => ({
        ...conv,
        member_count: members[0]?.count ?? 0,
      }));
    },
  });
}

/** IDs de conversaciones donde el usuario actual es miembro. */
export function useMyMemberships() {
  const userId = useSession((s) => s.session?.user.id);
  return useQuery({
    queryKey: ['memberships', userId] as const,
    enabled: !!userId,
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await supabase
        .from('conversation_members')
        .select('conversation_id')
        .eq('user_id', userId as string);
      if (error) throw error;
      return new Set((data ?? []).map((r: { conversation_id: string }) => r.conversation_id));
    },
  });
}

export function useJoinSpace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (conversationId: string) => {
      const { error } = await supabase.rpc('join_space', { p_conversation_id: conversationId });
      if (error) throw error;
      return conversationId;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.spaces });
      qc.invalidateQueries({ queryKey: queryKeys.chats });
      qc.invalidateQueries({ queryKey: ['memberships'] });
    },
  });
}

export function useCreateSpace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { title: string; description: string; topic: string }) => {
      const { data, error } = await supabase.rpc('create_space', {
        p_title: input.title,
        p_description: input.description,
        p_topic: input.topic,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.spaces });
      qc.invalidateQueries({ queryKey: queryKeys.chats });
      qc.invalidateQueries({ queryKey: ['memberships'] });
    },
  });
}

// ════════════════════════════════════════════════════════════════
// Bolsa de trabajo
// ════════════════════════════════════════════════════════════════

export interface JobFilters {
  seniority?: JobSeniority;
  modality?: JobModality;
  /** Tag exacto del stack (ej: "react"). */
  stack?: string;
  /** Texto parcial sobre location (ilike). */
  location?: string;
}

export const JOBS_PAGE_SIZE = 20;

export const SENIORITY_LABELS: Record<JobSeniority, string> = {
  junior: 'Junior',
  semi_senior: 'Semi senior',
  senior: 'Senior',
  lead: 'Lead',
};

export const MODALITY_LABELS: Record<JobModality, string> = {
  remote: 'Remoto',
  hybrid: 'Híbrido',
  onsite: 'Presencial',
};

/** Feed paginado de ofertas activas, con filtros opcionales. */
export function useJobs(filters: JobFilters, page: number) {
  return useQuery({
    queryKey: queryKeys.jobs({ ...filters, page }),
    queryFn: async (): Promise<{ items: Job[]; hasMore: boolean }> => {
      let q = supabase
        .from('jobs')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .range(0, (page + 1) * JOBS_PAGE_SIZE); // acumulado: páginas 0..page
      if (filters.seniority) q = q.eq('seniority', filters.seniority);
      if (filters.modality) q = q.eq('modality', filters.modality);
      if (filters.stack) q = q.contains('stack', [filters.stack.trim().toLowerCase()]);
      if (filters.location) q = q.ilike('location', `%${filters.location.trim()}%`);
      const { data, error } = await q;
      if (error) throw error;
      const rows = (data ?? []) as Job[];
      const limit = (page + 1) * JOBS_PAGE_SIZE;
      return { items: rows.slice(0, limit), hasMore: rows.length > limit };
    },
    placeholderData: (prev) => prev,
  });
}

export function useJob(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.job(id ?? ''),
    enabled: !!id,
    queryFn: async (): Promise<Job> => {
      const { data, error } = await supabase
        .from('jobs')
        .select('*')
        .eq('id', id as string)
        .single();
      if (error) throw error;
      return data as Job;
    },
  });
}

export interface NewJobInput {
  title: string;
  company: string;
  description: string;
  seniority: JobSeniority;
  modality: JobModality;
  stack: string[];
  location: string | null;
  salary_range: string | null;
  apply_url: string | null;
  apply_email: string | null;
}

export function useCreateJob() {
  const qc = useQueryClient();
  const userId = useSession((s) => s.session?.user.id);
  return useMutation({
    mutationFn: async (input: NewJobInput): Promise<Job> => {
      const { data, error } = await supabase
        .from('jobs')
        .insert({ ...input, posted_by: userId as string })
        .select('*')
        .single();
      if (error) throw error;
      return data as Job;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['jobs'] });
    },
  });
}

export function useDeactivateJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (jobId: string) => {
      const { error } = await supabase.from('jobs').update({ is_active: false }).eq('id', jobId);
      if (error) throw error;
    },
    onSuccess: (_d, jobId) => {
      qc.invalidateQueries({ queryKey: ['jobs'] });
      qc.invalidateQueries({ queryKey: queryKeys.job(jobId) });
    },
  });
}

// ════════════════════════════════════════════════════════════════
// Perfiles
// ════════════════════════════════════════════════════════════════

export function usePublicProfile(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.profile(id ?? ''),
    enabled: !!id,
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', id as string)
        .single();
      if (error) throw error;
      return data as Profile;
    },
  });
}

export interface ProfileUpdate {
  display_name?: string;
  bio?: string | null;
  tech_stack?: string[];
  province?: string;
  looking_for_work?: boolean;
  avatar_key?: string | null;
  show_presence?: boolean;
  push_preview?: boolean;
}

/** Actualiza el perfil propio y sincroniza el store de sesión. */
export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: ProfileUpdate): Promise<Profile> => {
      const userId = useSession.getState().session?.user.id;
      if (!userId) throw new Error('No hay sesión activa');
      const { data, error } = await supabase
        .from('profiles')
        .update(patch)
        .eq('id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return data as Profile;
    },
    onSuccess: (profile) => {
      useSession.getState().setProfile(profile);
      qc.invalidateQueries({ queryKey: queryKeys.myProfile });
      qc.invalidateQueries({ queryKey: queryKeys.profile(profile.id) });
    },
  });
}

// ════════════════════════════════════════════════════════════════
// Bloqueos
// ════════════════════════════════════════════════════════════════

export interface BlockedUser {
  blocked_id: string;
  created_at: string;
  profile: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_key'>;
}

export function useBlockedUsers() {
  const userId = useSession((s) => s.session?.user.id);
  return useQuery({
    queryKey: queryKeys.blocked,
    enabled: !!userId,
    queryFn: async (): Promise<BlockedUser[]> => {
      const { data, error } = await supabase
        .from('blocked_users')
        .select('blocked_id, created_at, profile:profiles!blocked_users_blocked_id_fkey(id, username, display_name, avatar_key)')
        .eq('blocker_id', userId as string)
        .order('created_at', { ascending: false });
      if (error) throw error;
      type Row = {
        blocked_id: string;
        created_at: string;
        profile: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_key'>;
      };
      return (data ?? []) as unknown as Row[];
    },
  });
}

export function useBlockUser() {
  const qc = useQueryClient();
  const userId = useSession((s) => s.session?.user.id);
  return useMutation({
    mutationFn: async (blockedId: string) => {
      const { error } = await supabase
        .from('blocked_users')
        .insert({ blocker_id: userId as string, blocked_id: blockedId });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.blocked });
    },
  });
}

export function useUnblockUser() {
  const qc = useQueryClient();
  const userId = useSession((s) => s.session?.user.id);
  return useMutation({
    mutationFn: async (blockedId: string) => {
      const { error } = await supabase
        .from('blocked_users')
        .delete()
        .eq('blocker_id', userId as string)
        .eq('blocked_id', blockedId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.blocked });
    },
  });
}

// ════════════════════════════════════════════════════════════════
// Reportes / moderación
// ════════════════════════════════════════════════════════════════

export interface ReportInput {
  target_user_id?: string;
  message_id?: string;
  conversation_id?: string;
  reason: string;
}

export function useCreateReport() {
  const userId = useSession((s) => s.session?.user.id);
  return useMutation({
    mutationFn: async (input: ReportInput) => {
      const { error } = await supabase
        .from('reports')
        .insert({ ...input, reporter_id: userId as string });
      if (error) throw error;
    },
  });
}

export interface ReportWithMeta extends Report {
  reporter: Pick<Profile, 'id' | 'username' | 'display_name'> | null;
  target_user: Pick<Profile, 'id' | 'username' | 'display_name'> | null;
}

export function useReports(status: ReportStatus | 'all') {
  return useQuery({
    queryKey: [...queryKeys.reports, status] as const,
    queryFn: async (): Promise<ReportWithMeta[]> => {
      let q = supabase
        .from('reports')
        .select(
          '*, reporter:profiles!reports_reporter_id_fkey(id, username, display_name), target_user:profiles!reports_target_user_id_fkey(id, username, display_name)'
        )
        .order('created_at', { ascending: false });
      if (status !== 'all') q = q.eq('status', status);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as ReportWithMeta[];
    },
  });
}

/** Cuerpo del mensaje reportado; puede fallar por RLS si no somos miembros. */
export function useReportedMessage(messageId: string | null) {
  return useQuery({
    queryKey: ['reported-message', messageId] as const,
    enabled: !!messageId,
    retry: false,
    queryFn: async (): Promise<{ body: string | null; deleted_at: string | null } | null> => {
      const { data, error } = await supabase
        .from('messages')
        .select('body, deleted_at')
        .eq('id', messageId as string)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useResolveReport() {
  const qc = useQueryClient();
  const userId = useSession((s) => s.session?.user.id);
  return useMutation({
    mutationFn: async (input: { reportId: string; status: 'resolved' | 'dismissed' }) => {
      const { error } = await supabase
        .from('reports')
        .update({
          status: input.status,
          resolved_by: userId as string,
          resolved_at: new Date().toISOString(),
        })
        .eq('id', input.reportId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.reports });
    },
  });
}

export function useModDeleteMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (messageId: string) => {
      const { error } = await supabase.rpc('mod_delete_message', { p_message_id: messageId });
      if (error) throw error;
    },
    onSuccess: (_d, messageId) => {
      qc.invalidateQueries({ queryKey: ['reported-message', messageId] });
      qc.invalidateQueries({ queryKey: queryKeys.reports });
    },
  });
}

// ════════════════════════════════════════════════════════════════
// DM
// ════════════════════════════════════════════════════════════════

export function useCreateDm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (otherUserId: string): Promise<string> => {
      const { data, error } = await supabase.rpc('create_dm', { p_other_user: otherUserId });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.chats });
    },
  });
}

// ════════════════════════════════════════════════════════════════
// Helpers
// ════════════════════════════════════════════════════════════════

/** Mensaje legible a partir de un error desconocido. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const m = (err as { message: unknown }).message;
    if (typeof m === 'string') return m;
  }
  return 'Ocurrió un error inesperado. Probá de nuevo.';
}
