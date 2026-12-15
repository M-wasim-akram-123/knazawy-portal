'use client';

import { counterSignInCopy } from '@knazawy/i18n';
import { can, formatDisplayDate, todayInRiyadh } from '@knazawy/shared';
import { LanguageSwitcher } from '@knazawy/ui-shell';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useChrome, useCopy } from '../../lib/i18n';
import { api, clearSession, writeSessionUser } from '../../lib/session';

import './counter.css';

const REMEMBERED = 'knazawy.counterEmail';
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'] as const;

/**
 * The restaurant counter's own sign-in: a full-screen terminal with a big clock and a number
 * pad, so a cashier signs in by touch and lands on the till. The email is remembered on this
 * device. Only accounts that can work the till get through; others are pointed to the main
 * sign-in.
 */
export function CounterSignIn() {
  const t = useCopy(counterSignInCopy);
  const chrome = useChrome();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [clock, setClock] = useState('');

  useEffect(() => {
    try {
      setEmail(window.localStorage.getItem(REMEMBERED) ?? 'cashier@karam.local');
    } catch {
      setEmail('cashier@karam.local');
    }
    const tick = () =>
      setClock(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Riyadh',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(new Date()),
      );
    tick();
    const timer = window.setInterval(tick, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  function press(key: (typeof KEYS)[number]) {
    setError('');
    if (key === 'clear') setPassword('');
    else if (key === 'back') setPassword((current) => current.slice(0, -1));
    else setPassword((current) => (current.length < 72 ? current + key : current));
  }

  async function submit() {
    setPending(true);
    setError('');
    try {
      const result = await api.login(email.trim(), password);
      if (!can(result.user.role, 'pos', 'C')) {
        await api.logout().catch(() => undefined);
        clearSession();
        setError(t.notCounter);
        return;
      }
      writeSessionUser(result.user);
      try {
        window.localStorage.setItem(REMEMBERED, email.trim());
      } catch {
        // Remembering is a convenience only.
      }
      router.push('/sales/till');
      router.refresh();
    } catch {
      setError(t.wrong);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="kz-counter">
      <section className="kz-counter-side">
        <div className="kz-counter-brand">
          <Image src="/logo-mark.png" alt="" width={52} height={60} priority />
          <span>{t.eyebrow}</span>
        </div>
        <div className="kz-counter-clock">
          <strong>{clock}</strong>
          <span>{formatDisplayDate(todayInRiyadh())}</span>
        </div>
        <LanguageSwitcher label={chrome.language} className="kz-counter-language" />
      </section>

      <form
        className="kz-counter-card"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p className="kz-eyebrow">{t.eyebrow}</p>
        <h1>{t.title}</h1>
        <p className="kz-counter-intro">{t.intro}</p>

        <label className="kz-field">
          <span className="kz-field-label">{t.email}</span>
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label className="kz-field">
          <span className="kz-field-label">{t.password}</span>
          <input
            className="kz-counter-secret"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>

        <div className="kz-counter-pad" role="group" aria-label={t.password}>
          {KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className={key === 'clear' || key === 'back' ? 'is-tool' : undefined}
              onClick={() => press(key)}
            >
              {key === 'clear' ? t.clear : key === 'back' ? '⌫' : key}
            </button>
          ))}
        </div>

        {error ? (
          <p className="kz-error" role="alert">
            {error}
          </p>
        ) : null}
        <button className="kz-button kz-counter-go" type="submit" disabled={pending || !password}>
          {pending ? t.signingIn : t.signIn}
        </button>
        <Link className="kz-counter-staff" href="/login">
          {t.staffSignIn}
        </Link>
      </form>
    </main>
  );
}
