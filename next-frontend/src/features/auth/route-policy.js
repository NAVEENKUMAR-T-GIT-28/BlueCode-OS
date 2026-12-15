// Passive inspection is not an authenticated session. No backend access is enabled.
export function founderDestination({passive, loading, error, data}) {
  if (passive) return null;
  if (loading) return 'loading';
  if (error?.status === 401) return '/login';
  if (error || !data?.user || typeof data.navigation?.onboardingComplete !== 'boolean') return 'error';
  return data.navigation.onboardingComplete ? null : '/onboarding';
}
