'use client';

import { staffSignInCopy } from '@knazawy/i18n';
import { can } from '@knazawy/shared';
import { AuthFeatures, PasswordInput } from '@knazawy/ui-shell';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { useChrome, useCommon, useCopy } from '../../lib/i18n';
import { api, writeSessionUser } from '../../lib/session';

import { Field } from './Field';

export function SignInScreen() {
  const router = useRouter();
  const t = useCopy(staffSignInCopy);
  const common = useCommon();
  const chrome = useChrome();
  const [email, setEmail] = useState('admin@karam.local');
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
            // Counter staff go straight to the till; everyone else to their overview.
            const counterOnly =
              can(result.user.role, 'pos', 'C') && !can(result.user.role, 'service_requests', 'R');
            router.push(counterOnly ? '/sales/till' : '/');
            router.refresh();
          })
          .catch((caught: unknown) => {
            setError(caught instanceof Error ? caught.message : t.wrongCredentials);
          })
          .finally(() => setPending(false));
      }}
    >
      <div className="kz-auth-aside">
        <div className="kz-auth-brand">
          <Image
            className="kz-auth-logo"
            src="/logo-mark.png"
            alt=""
            width={56}
            height={64}
            priority
          />
          <span className="kz-auth-chip">KARAM / {t.chipStaff}</span>
        </div>
        <div className="kz-auth-visual kz-auth-visual-features">
          <AuthFeatures
            liveTag={t.liveTag}
            items={[
              { icon: 'orders', title: t.featOrdersTitle, text: t.featOrdersText },
              { icon: 'kitchen', title: t.featKitchenTitle, text: t.featKitchenText },
              { icon: 'till', title: t.featTillTitle, text: t.featTillText },
            ]}
          />
        </div>
        <div className="kz-auth-copy">
          <h2>{t.heading}</h2>
          <p>{t.subheading}</p>
        </div>
        <div className="kz-auth-foot">
          {t.footStore} <span /> {t.footKitchen} <span /> {t.footFinance}
        </div>
      </div>
      <div className="kz-auth-form">
        <div className="kz-page-head">
          <p className="kz-auth-kicker">{t.kicker}</p>
          <h1>{common.signIn}</h1>
          <p>{t.intro}</p>
        </div>
        <Field label={t.email}>
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </Field>
        <Field label={t.password}>
          <PasswordInput
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            showLabel={chrome.showPassword}
            hideLabel={chrome.hidePassword}
          />
        </Field>
        {error ? (
          <p className="kz-error" role="alert">
            {error}
          </p>
        ) : null}
        <button className="kz-button kz-button-block" type="submit" disabled={pending}>
          {common.signIn}
        </button>
        <p className="kz-auth-note">{t.note}</p>
        <Link className="kz-auth-counter-link" href="/counter">
          {t.counterLink} ›
        </Link>
      </div>
    </form>
  );
}
