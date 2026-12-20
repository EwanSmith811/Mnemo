'use client';

import Image from 'next/image';
import { signIn } from 'next-auth/react';
import { useState } from 'react';
import button from './google-sign-in.png';

export default function GoogleSignIn({ callbackUrl }: { callbackUrl: string }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        aria-busy={pending}
        onClick={async () => {
          setPending(true);
          setFailed(false);
          try {
            await signIn('google', { callbackUrl });
          } catch {
            setFailed(true);
          } finally {
            setPending(false);
          }
        }}
      >
        <Image
          src={button}
          alt="Sign in with Google"
          width={207}
          height={46}
          unoptimized
        />
      </button>
      {failed && <p role="alert">Couldn’t reach Google. Please try again.</p>}
    </>
  );
}
