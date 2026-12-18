import type { ComponentType } from 'react';
import { type LoaderFunctionArgs, createBrowserRouter } from 'react-router';
import type { ManageBookingResponse, PublicBusinessResponse } from '../shared/types';
import { api } from './lib/api';
import { keys } from './lib/queries';
import { queryClient } from './lib/query-client';
import Landing from './pages/Landing';
import NotFound from './pages/NotFound';
import RouteError from './pages/RouteError';

const page = (load: () => Promise<{ default: ComponentType }>) => async () => ({ Component: (await load()).default });

/** Start the page's first request while its code chunk downloads, instead of after. */
const prefetchPublic = ({ params }: LoaderFunctionArgs) => {
  const slug = params.slug ?? '';
  void queryClient.prefetchQuery({ queryKey: keys.publicBusiness(slug), queryFn: () => api<PublicBusinessResponse>(`/public/${slug}`) });
  return null;
};
const prefetchManage = ({ params }: LoaderFunctionArgs) => {
  const token = params.token ?? '';
  void queryClient.prefetchQuery({ queryKey: keys.manage(token), queryFn: () => api<ManageBookingResponse>(`/manage/${token}`) });
  return null;
};

export const router = createBrowserRouter([
  { path: '/', Component: Landing, ErrorBoundary: RouteError },
  { path: '/login', lazy: page(() => import('./pages/Login')), ErrorBoundary: RouteError },
  { path: '/signup', lazy: page(() => import('./pages/Signup')), ErrorBoundary: RouteError },
  { path: '/onboarding', lazy: page(() => import('./pages/Onboarding')), ErrorBoundary: RouteError },
  { path: '/b/:slug', loader: prefetchPublic, lazy: page(() => import('./pages/booking/BookingPage')), ErrorBoundary: RouteError },
  { path: '/b/:slug/booked/:token', loader: prefetchManage, lazy: page(() => import('./pages/booking/BookedPage')), ErrorBoundary: RouteError },
  { path: '/manage/:token', loader: prefetchManage, lazy: page(() => import('./pages/booking/ManagePage')), ErrorBoundary: RouteError },
  {
    path: '/app',
    lazy: page(() => import('./layouts/AppLayout')),
    ErrorBoundary: RouteError,
    children: [
      { index: true, lazy: page(() => import('./pages/app/Home')) },
      { path: 'calendar', lazy: page(() => import('./pages/app/Calendar')) },
      { path: 'bookings', lazy: page(() => import('./pages/app/Bookings')) },
      { path: 'services', lazy: page(() => import('./pages/app/Services')) },
      { path: 'staff', lazy: page(() => import('./pages/app/Staff')) },
      { path: 'settings', lazy: page(() => import('./pages/app/Settings')) },
    ],
  },
  { path: '*', Component: NotFound },
]);
