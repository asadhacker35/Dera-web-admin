import React from 'react';
import { Globe, LogIn, Moon, ShieldCheck, Sun } from 'lucide-react';
import { FIREBASE_META } from '../firebase/client';
import type { LanguageCode, ThemeMode } from '../types/restaurant';
import { t } from '../i18n/copy';

interface AuthGateProps {
  lang: LanguageCode;
  theme: ThemeMode;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onGoogleSignIn: () => void;
  onRedirectSignIn: () => void;
  onOpenDemo: () => void;
  authError: string | null;
  busy: boolean;
  deniedEmail?: string | null;
  onSignOut?: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  lang,
  theme,
  onToggleLang,
  onToggleTheme,
  onGoogleSignIn,
  onRedirectSignIn,
  onOpenDemo,
  authError,
  busy,
  deniedEmail,
  onSignOut,
}) => {
  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="h-14 px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center justify-between gap-6">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="./branding/admin/admin-icon-192.png"
            alt="Dera Shanwari"
            className="w-8 h-8 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700"
          />
          <span className="font-display font-bold text-base tracking-tight whitespace-nowrap">
            Dera Shanwari Admin
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{theme === 'dark' ? t(lang, 'Light', 'لائٹ') : t(lang, 'Dark', 'ڈارک')}</span>
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap transition-colors"
          >
            <Globe className="w-4 h-4" />
            <span>{lang === 'ur' ? 'English' : 'اردو'}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] rounded-xl overflow-hidden">
          <section className="lg:col-span-6 p-8 lg:p-10 border-b lg:border-b-0 lg:border-e border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-8">
            <div className="space-y-4">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                {t(lang, 'Central Operations Monitor', 'مرکزی مانیٹرنگ کنسول')}
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight">
                {t(
                  lang,
                  'One clean place to monitor every app, order, and account.',
                  'تمام ایپس، آرڈرز اور اکاؤنٹس کی مکمل مانیٹرنگ ایک ہی جگہ پر۔',
                )}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {t(
                  lang,
                  'Connected directly to your live Dera Shanwari Firebase database. Track Counter POS activity, Waiter table service, Customer Website orders, Rider deliveries, and Staff accounts in real time.',
                  'آپ کے لائیو فائربیس ڈیٹابیس سے براہِ راست منسلک۔ کاؤنٹر ایپ کا کام، ویٹر کے آرڈرز، کسٹمر ویب سائٹ، رائیڈر کیش اور سب کے اکاؤنٹس لائیو دیکھیں۔',
                )}
              </p>
            </div>

            <div className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t(lang, 'Connected Ecosystem Apps', 'منسلک ایپس (مشترکہ ڈیٹابیس)')}
              </p>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-sm">
                <div className="text-slate-800 dark:text-slate-200 font-medium">
                  Counter / POS App
                  <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                    {t(lang, 'Walk-in, takeaway & printing', 'بلنگ، ٹیک اوے اور پرنٹنگ')}
                  </span>
                </div>
                <div className="text-slate-800 dark:text-slate-200 font-medium">
                  Waiter App
                  <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                    {t(lang, 'Dining tables & KOT orders', 'ٹیبل سروس اور آرڈرز')}
                  </span>
                </div>
                <div className="text-slate-800 dark:text-slate-200 font-medium">
                  Customer Website
                  <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                    {t(lang, 'Online orders & payment proofs', 'آن لائن آرڈرز اور پیمنٹ پروف')}
                  </span>
                </div>
                <div className="text-slate-800 dark:text-slate-200 font-medium">
                  Rider Delivery App
                  <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                    {t(lang, 'Dispatch & COD settlement', 'ڈیلیوری اور کیش سیٹلمنٹ')}
                  </span>
                </div>
              </div>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 pt-2">
                Firebase: {FIREBASE_META.projectId} · DB synced
              </p>
            </div>
          </section>

          <section className="lg:col-span-6 p-8 lg:p-10 flex flex-col justify-center gap-6">
            {deniedEmail ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-semibold text-sm">
                  <ShieldCheck className="w-5 h-5" />
                  <span>{t(lang, 'Admin authorization required', 'ایڈمن رسائی درکار ہے')}</span>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {t(
                    lang,
                    `The account ${deniedEmail} is signed in, but is not listed as an active Owner or Manager in authorizedEmails.`,
                    `اکاؤنٹ ${deniedEmail} لاگ ان ہے لیکن اسے ایڈمن یا مینیجر کی اجازت نہیں ہے۔`,
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  {onSignOut && (
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="h-10 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-sm font-medium hover:opacity-90 transition-opacity"
                    >
                      {t(lang, 'Switch Google Account', 'دوسرا اکاؤنٹ منتخب کریں')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenDemo}
                    className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    {t(lang, 'Open Preview Monitor', 'ڈیمو مانیٹر کھولیں')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-bold text-slate-950 dark:text-white">
                    {t(lang, 'Sign in as Owner or Manager', 'اونر یا مینیجر لاگ ان')}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    {t(
                      lang,
                      'Use your authorized Google account to view live Firestore data across all connected restaurant apps.',
                      'تمام کنیکٹڈ ایپس کا لائیو ڈیٹا دیکھنے کے لیے اپنے مجاز گوگل اکاؤنٹ سے سائن ان کریں۔',
                    )}
                  </p>
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 leading-relaxed"
                  >
                    {authError}
                  </div>
                )}

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onGoogleSignIn}
                    className="w-full h-11 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>
                      {busy
                        ? t(lang, 'Signing in...', 'سائن ان ہو رہا ہے...')
                        : t(lang, 'Sign in with Google', 'گوگل اکاؤنٹ سے سائن ان کریں')}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onRedirectSignIn}
                      className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors cursor-pointer"
                    >
                      {t(lang, 'Redirect Login', 'ری ڈائریکٹ لاگ ان')}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenDemo}
                      className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors cursor-pointer"
                    >
                      {t(lang, 'Preview Monitor (Demo)', 'پریویو مانیٹر (ڈیمو)')}
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(
                    lang,
                    'Preview Monitor uses local sample data so you can inspect the interface offline. Sign in with Google for live Firestore sync.',
                    'پریویو مانیٹر آف لائن ڈیمو ڈیٹا دکھاتا ہے۔ لائیو ڈیٹا کے لیے گوگل سے سائن ان کریں۔',
                  )}
                </p>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
