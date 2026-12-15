// Passive inspection is not an authenticated session. No backend access is enabled.
export function founderDestination({passive, loading, error, data}) {
  if (passive) return null;
  if (loading) return 'loading';
  if (error?.status === 401) return '/login';
  if (error || !data?.user || typeof data.navigation?.onboardingComplete !== 'boolean') return 'error';
  return data.navigation.onboardingComplete ? null : '/onboarding';
}

// Only fixed internal destinations; never trust a return URL.
export function routeAccess(state, area) {
  if (state.passive || area === 'public') return null;
  if (state.loading) return 'loading';
  if (state.error?.status === 401) return area === 'login' ? null : '/login';
  if (state.error) return area === 'login' ? null : 'error';
  if (!state.data) return area === 'login' ? null : 'loading';
  const {user,navigation}=state.data;
  if (user?.role !== 'owner' || !user.id || !user.startupId || typeof navigation?.onboardingComplete !== 'boolean') return 'error';
  if (area === 'login') return navigation.onboardingComplete ? '/dashboard' : '/onboarding';
  if (area === 'onboarding') return navigation.onboardingComplete ? '/dashboard' : null;
  if (area === 'founder') return navigation.onboardingComplete ? null : '/onboarding';
  return 'error';
}
