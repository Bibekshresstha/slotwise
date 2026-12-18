import { type QueryClient, useQuery } from '@tanstack/react-query';
import type { BusinessDto, MeResponse, Paginated, ServiceDto, StaffDto } from '../../shared/types';
import { ApiError, api } from './api';

export const keys = {
  me: ['me'] as const,
  summary: ['dashboard', 'summary'] as const,
  calendar: (start: string, days: number) => ['calendar', start, days] as const,
  bookings: (params: Record<string, unknown>) => ['bookings', params] as const,
  services: ['services'] as const,
  staff: ['staff'] as const,
  publicBusiness: (slug: string) => ['public', slug] as const,
  availability: (slug: string, serviceId: string, staffId: string, from: string, to: string) =>
    ['availability', slug, serviceId, staffId, from, to] as const,
  manage: (token: string) => ['manage', token] as const,
};

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: () => api<MeResponse>('/auth/me'),
    retry: false,
    staleTime: 60_000,
  });
}

/** The logged-in owner's business (the app layout guarantees it exists). */
export function useBusiness(): BusinessDto {
  const { data } = useMe();
  if (!data?.business) throw new ApiError(409, 'ONBOARDING_REQUIRED', 'Set up your business first.');
  return data.business;
}

export function useServices() {
  return useQuery({
    queryKey: keys.services,
    queryFn: () => api<Paginated<ServiceDto>>('/services', { query: { pageSize: 100 } }),
  });
}

export function useStaff() {
  return useQuery({
    queryKey: keys.staff,
    queryFn: () => api<Paginated<StaffDto>>('/staff', { query: { pageSize: 100 } }),
  });
}

/** After any booking change, everything that shows bookings needs fresh data. */
export function invalidateBookings(client: QueryClient) {
  return Promise.all([
    client.invalidateQueries({ queryKey: ['dashboard'] }),
    client.invalidateQueries({ queryKey: ['calendar'] }),
    client.invalidateQueries({ queryKey: ['bookings'] }),
  ]);
}
