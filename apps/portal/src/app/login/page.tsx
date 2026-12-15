'use client';

import { portalSignInCopy } from '@knazawy/i18n';
import { AuthFeatures, PasswordInput } from '@knazawy/ui-shell';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { useChrome, useCommon, useCopy } from '../../lib/i18n';
import { api, writeSessionUser } from '../../lib/session';

export default function LoginPage() {
  const t = useCopy(portalSignInCopy);
  const common = useCommon();
  const chrome = useChrome();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  return (
    <form
      className="kz-panel kz-signin-card kz-form"
      onSubmit={(event) => {
        event.preventDefault();
        setPending(true);
        setError('');
        void api
          .login(email, password)
          .then((result) => {
            writeSessionUser(result.user);
            router.push('/');
            router.refresh();
          })
          .catch((caught: unknown) => {
            setError(caught instanceof Error ? caught.message : t.wrongLogin);
          })
          .finally(() => setPending(false));
      }}
    >
      <div className="kz-auth-aside kz-auth-aside-partner">
        <div className="kz-auth-brand">
          <Image
            className="kz-auth-logo"
            src="/logo-mark.png"
            alt=""
            width={56}
            height={64}
            priority
          />
          <span className="kz-auth-chip">{t.chip}</span>
        </div>
        <div className="kz-auth-visual kz-auth-visual-features">
          <AuthFeatures
            items={[
              { icon: 'request', title: t.featRequestsTitle, text: t.featRequestsText },
              { icon: 'track', title: t.featTrackTitle, text: t.featTrackText },
              { icon: 'bill', title: t.featBillsTitle, text: t.featBillsText },
            ]}
          />
        </div>
        <div className="kz-auth-copy">
          <h2>{t.headline}</h2>
          <p>{t.tagline}</p>
        </div>
        <div className="kz-auth-foot">
          {t.footRequest} <span /> {t.footDelivery} <span /> {t.footInvoice}
        </div>
      </div>
      <div className="kz-auth-form">
        <div className="kz-page-head">
          <p className="kz-auth-kicker">{t.kicker}</p>
          <h1>{common.signIn}</h1>
          <p>{t.lead}</p>
        </div>
        <label className="kz-field">
          <span>{t.email}</span>
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label className="kz-field">
          <span>{t.password}</span>
          <PasswordInput
            autoComplete="current-password"
            showLabel={chrome.showPassword}
            hideLabel={chrome.hidePassword}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        {error ? (
          <p className="kz-error" role="alert">
            {error}
          </p>
        ) : null}
        <button className="kz-button kz-button-block" type="submit" disabled={pending}>
          {common.signIn}
        </button>
        <p className="kz-auth-note">{t.privacyNote}</p>
      </div>
    </form>
  );
}
