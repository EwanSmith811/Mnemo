import HeroMap from '@/components/HeroMap';
import GoogleSignIn from './GoogleSignIn';

export const metadata = { title: 'Sign in' };

export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}) {
  const { error, callbackUrl } = await searchParams;
  const destination =
    typeof callbackUrl === 'string' && /^\/(?![\\/])/.test(callbackUrl)
      ? callbackUrl
      : '/';
  return (
    <main className="library-page">
      <section className="hero">
        <div className="hero-top">
          <h1>Open your study library.</h1>
          <div className="hero-aside">
            {error ? (
              <p role="alert">
                {error === 'AccessDenied'
                  ? 'This Google account doesn’t have access. Choose the account that owns this library.'
                  : 'Sign-in didn’t finish. Please try again.'}
              </p>
            ) : (
              <p>
                Sign in with the Google account that owns this private library.
              </p>
            )}
            <GoogleSignIn callbackUrl={destination} />
          </div>
        </div>
        <HeroMap />
      </section>
    </main>
  );
}
