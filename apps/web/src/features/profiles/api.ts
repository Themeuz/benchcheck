import type {
  ProfileDocumentInput,
  ProfileDto,
  ProfileSummaryDto,
  SecretValueDto,
} from '@benchcheck/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/lib/api';

export const profileKeys = {
  all: ['profiles'] as const,
  list: (includeArchived: boolean) => ['profiles', 'list', includeArchived] as const,
  detail: (id: string) => ['profiles', 'detail', id] as const,
};

export const useProfiles = (includeArchived = false) =>
  useQuery({
    queryKey: profileKeys.list(includeArchived),
    queryFn: () => api.get<ProfileSummaryDto[]>(`/api/profiles?includeArchived=${includeArchived}`),
  });

export const useProfile = (id: string | undefined) =>
  useQuery({
    queryKey: profileKeys.detail(id ?? ''),
    queryFn: () => api.get<ProfileDto>(`/api/profiles/${id}`),
    enabled: !!id,
  });

function useProfileMutation<TVars>(fn: (vars: TVars) => Promise<ProfileDto>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (profile) => {
      qc.setQueryData(profileKeys.detail(profile.id), profile);
      void qc.invalidateQueries({ queryKey: ['profiles', 'list'] });
    },
  });
}

export const useCreateProfile = () =>
  useProfileMutation((doc: ProfileDocumentInput) => api.post<ProfileDto>('/api/profiles', doc));

export const useUpdateProfile = (id: string) =>
  useProfileMutation((doc: ProfileDocumentInput) =>
    api.put<ProfileDto>(`/api/profiles/${id}`, doc),
  );

export const usePublishProfile = () =>
  useProfileMutation((id: string) => api.post<ProfileDto>(`/api/profiles/${id}/publish`));

export const useDuplicateProfile = () =>
  useProfileMutation((id: string) => api.post<ProfileDto>(`/api/profiles/${id}/duplicate`));

export const useArchiveProfile = () =>
  useProfileMutation(({ id, archived }: { id: string; archived: boolean }) =>
    api.post<ProfileDto>(`/api/profiles/${id}/archive`, { archived }),
  );

export const useImportProfile = () =>
  useProfileMutation((yaml: string) => api.post<ProfileDto>('/api/profiles/import', { yaml }));

export function useDeleteProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/profiles/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: profileKeys.all }),
  });
}

export const revealProfileSecret = (id: string, key: string) =>
  api.get<SecretValueDto>(`/api/profiles/${id}/secrets/${key}`).then((r) => r.value);

export const profileExportUrl = (id: string) => `/api/profiles/${id}/export`;
