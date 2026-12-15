// Navigation is derived only from the restored founder session.
export async function signIn(login,email,password) {
  if(typeof login!=='function') throw Error('Authentication unavailable');
  const normalized=email.trim().toLowerCase();
  if(!normalized||!password||new TextEncoder().encode(password).length>72) throw Error('Invalid credentials');
  const result=await login(normalized,password);
  if(typeof result?.navigation?.onboardingComplete!=='boolean') throw Error('Session unavailable');
  return result.navigation.onboardingComplete?'/dashboard':'/onboarding';
}
