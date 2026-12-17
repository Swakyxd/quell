// One hook per API call. TanStack Query caches results, refetches in the background, and
// polls the incident views every 10 s so new alerts and escalations appear without a reload.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';

const POLL_MS = 10_000;

/** Drop empty filters so they don't become `?status=&severity=` in the URL. */
const clean = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v != null));

// Unlike the other hooks this returns the whole { data, meta } envelope: the list page needs meta for pagination.
export const useIncidents = (filters) =>
  useQuery({
    queryKey: ['incidents', filters],
    queryFn: () => api(`/incidents?${new URLSearchParams(clean(filters))}`),
    refetchInterval: POLL_MS,
    placeholderData: (prev) => prev, // keep the old page visible while the next one loads
  });

export const useIncident = (id) =>
  useQuery({
    queryKey: ['incident', id],
    queryFn: () => api(`/incidents/${id}`).then((r) => r.data),
    refetchInterval: POLL_MS,
  });

export const useDailyMetrics = () =>
  useQuery({
    queryKey: ['metrics', 'daily'],
    queryFn: () => {
      // the last 7 calendar days, today included, in the viewer's own time zone
      const from = new Date();
      from.setHours(0, 0, 0, 0);
      from.setDate(from.getDate() - 6);
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return api(
        `/metrics/daily?${new URLSearchParams({ from: from.toISOString(), to: new Date().toISOString(), tz })}`,
      ).then((r) => r.data);
    },
    refetchInterval: 60_000,
  });

export const useMetrics = () =>
  useQuery({
    queryKey: ['metrics'],
    queryFn: () => api('/metrics/summary').then((r) => r.data),
    refetchInterval: 30_000,
  });

export const useServices = () =>
  useQuery({ queryKey: ['services'], queryFn: () => api('/services').then((r) => r.data) });

export const useOncall = (serviceId) =>
  useQuery({
    queryKey: ['oncall', serviceId],
    queryFn: () => api(`/oncall/current?service=${serviceId}`).then((r) => r.data),
    refetchInterval: 60_000,
  });

export const useApiKeys = (serviceId) =>
  useQuery({
    queryKey: ['apiKeys', serviceId],
    queryFn: () => api(`/services/${serviceId}/api-keys`).then((r) => r.data),
    enabled: Boolean(serviceId),
  });

export const usePostmortem = (id) =>
  useQuery({
    queryKey: ['postmortem', id],
    queryFn: () => api(`/incidents/${id}/postmortem`).then((r) => r.data),
    retry: false,
  });

/** A mutation that refreshes the given query keys when it succeeds. */
function useApiMutation(request, invalidate) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: (_data, vars) =>
      Promise.all(invalidate(vars).map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
}

const incidentKeys = (id) => [['incident', id], ['incidents'], ['metrics'], ['postmortem', id]];

export const useAcknowledge = () =>
  useApiMutation((id) => api(`/incidents/${id}/acknowledge`, { method: 'POST' }), incidentKeys);

export const useResolve = () =>
  useApiMutation((id) => api(`/incidents/${id}/resolve`, { method: 'POST' }), incidentKeys);

export const useEscalate = () =>
  useApiMutation((id) => api(`/incidents/${id}/escalate`, { method: 'POST' }), incidentKeys);

export const useReassign = () =>
  useApiMutation(
    ({ id, userId }) => api(`/incidents/${id}/reassign`, { method: 'POST', body: { userId } }),
    ({ id }) => incidentKeys(id),
  );

export const useUsers = () =>
  useQuery({ queryKey: ['users'], queryFn: () => api('/users').then((r) => r.data) });

export const useAddNote = () =>
  useApiMutation(
    ({ id, message }) => api(`/incidents/${id}/notes`, { method: 'POST', body: { message } }),
    ({ id }) => [['incident', id]],
  );

export const useSavePostmortem = () =>
  useApiMutation(
    ({ id, ...body }) => api(`/incidents/${id}/postmortem`, { method: 'PUT', body }),
    ({ id }) => [['postmortem', id]],
  );

export const useCreateService = () =>
  useApiMutation(
    (body) => api('/services', { method: 'POST', body }),
    () => [['services']],
  );

export const useCreateApiKey = () =>
  useApiMutation(
    ({ serviceId, name }) =>
      api(`/services/${serviceId}/api-keys`, { method: 'POST', body: { name } }),
    ({ serviceId }) => [['apiKeys', serviceId]],
  );

export const useRevokeApiKey = () =>
  useApiMutation(
    ({ keyId }) => api(`/api-keys/${keyId}`, { method: 'DELETE' }),
    ({ serviceId }) => [['apiKeys', serviceId]],
  );
