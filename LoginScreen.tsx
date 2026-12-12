import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Globe,
  LogIn,
  RefreshCw,
  ShieldCheck,
  UtensilsCrossed,
} from 'lucide-react';
import {useAdminData} from '../context/AdminDataContext';
import {firebaseConfig} from '../firebase';
import {safeExternalUrl} from '../lib/format';

const LIVE_ADMIN_URL = 'https://ais-pre-inwdwjhhit7sx3rsiuijum-932750413110.asia-northeast1.run.app/?mode=admin';
const FIREBASE_AUTH_SETTINGS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

export const LoginScreen: React.FC<{onBackToCustomer?: () => void}> = ({onBackToCustomer}) => {
  const {signInWithGoogle, signInWithGoogleRedirect, authError, user, logout, settings} = useAdminData();
  const logoSrc = safeExternalUrl(settings.logoUrl);

  const envInfo = useMemo(() => {
    if (typeof window === 'undefined') {
      return {isFile: false, hostname: '', href: LIVE_ADMIN_URL, isEmbedded: false};
    }
    const proto = window.location.protocol;
    const isFile = proto !== 'http:' && proto !== 'https:';
    const ua = navigator.userAgent || '';
    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }
    const isWebView = /;\s*wv\)|WebView|Android.*Version\/[\d.]+/i.test(ua);
    return {
      isFile,
      hostname: window.location.hostname || '',
      href: isFile ? LIVE_ADMIN_URL : window.location.href,
      isEmbedded: inIframe || isWebView,
    };
  }, []);

  const [domainAuthorized, setDomainAuthorized] = useState<boolean | null>(
    envInfo.isFile ? false : null,
  );
  const [copiedText, setCopiedText] = useState<string | null>(null);

  useEffect(() => {
    if (envInfo.isFile || !envInfo.hostname) {
      setDomainAuthorized(false);
      return;
    }
    let cancelled = false;
    fetch(
      `https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    )
      .then(async (r) => {
        if (!r.ok || cancelled) return;
        const data = (await r.json()) as {authorizedDomains?: string[]};
        const list = (data.authorizedDomains || []).map((d) => d.toLowerCase());
        if (!cancelled && list.length > 0) {
          setDomainAuthorized(list.includes(envInfo.hostname.toLowerCase()));
        }
      })
      .catch(() => {
        // Leave null if offline
      });
    return () => {
      cancelled = true;
    };
  }, [envInfo.isFile, envInfo.hostname]);

  const copyValue = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedText(label);
      setTimeout(() => setCopiedText((c) => (c === label ? null : c)), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const showUnauthorizedCard = !envInfo.isFile && domainAuthorized === false;

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100 flex items-center justify-center p-5">
      <div className="glass-panel rounded-3xl max-w-md w-full p-7 space-y-5">
        <div className="flex items-center gap-4">
          {logoSrc ? (
            <img
              src={logoSrc}
              alt="Dera Shanwari"
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-cover border border-cyan-400/25 bg-slate-900"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
              <UtensilsCrossed className="w-7 h-7" />
            </div>
          )}
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">Dera Shanwari</h1>
            <p className="text-sm text-slate-400">Admin Operations Platform · دیره شنوار</p>
          </div>
        </div>

        <div className="clay-card rounded-2xl p-4 space-y-2 text-sm text-slate-300">
          <div className="flex items-center gap-2 text-cyan-300 font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Authorized Admin &amp; Staff Access</span>
          </div>
          <p className="text-slate-400 leading-relaxed">
            Sign in with your verified Google account to manage POS, Kitchen Display, Menu &amp; Image AI, Inventory, Riders, and Reports.
          </p>
        </div>

        {envInfo.isFile && (
          <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-xs text-amber-100 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-semibold text-amber-200">
                  Local file preview detected (file://)
                </p>
                <p>
                  Google Sign-In cannot run from a local folder path (Firebase shows &ldquo;The requested action is invalid&rdquo;). Open the live hosted Admin website or deploy this folder to GitHub Pages.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={LIVE_ADMIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold hover:bg-amber-300 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Live Admin Website</span>
              </a>
              <button
                type="button"
                onClick={() => void copyValue(LIVE_ADMIN_URL, 'live-url')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-400/40 text-amber-100 hover:bg-amber-400/15 transition cursor-pointer"
              >
                {copiedText === 'live-url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedText === 'live-url' ? 'Copied' : 'Copy Live URL'}</span>
              </button>
            </div>
          </div>
        )}

        {showUnauthorizedCard && (
          <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-xs text-amber-100 space-y-3">
            <div className="flex items-start gap-2.5">
              <Globe className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-semibold text-amber-200">
                  Domain not yet authorized in Firebase
                </p>
                <p>
                  Add <code className="px-1.5 py-0.5 rounded bg-slate-900/80 text-cyan-200 font-mono">{envInfo.hostname}</code> in Firebase Console → Authentication → Settings → Authorized domains, otherwise Firebase shows &ldquo;The requested action is invalid&rdquo;.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void copyValue(envInfo.hostname, 'domain')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold hover:bg-amber-300 transition cursor-pointer"
              >
                {copiedText === 'domain' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedText === 'domain' ? 'Domain Copied' : `Copy ${envInfo.hostname}`}</span>
              </button>
              <a
                href={FIREBASE_AUTH_SETTINGS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-400/40 text-amber-100 hover:bg-amber-400/15 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Firebase Auth Settings</span>
              </a>
              <a
                href={LIVE_ADMIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/10 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Authorized Live App</span>
              </a>
            </div>
          </div>
        )}

        {authError && (
          <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-200 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-2">
              <p className="leading-relaxed">{authError}</p>
              {user && (
                <button
                  type="button"
                  onClick={logout}
                  className="text-xs font-semibold text-rose-300 underline hover:text-white cursor-pointer"
                >
                  Sign out ({user.email})
                </button>
              )}
            </div>
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={envInfo.isFile}
            className="clay-button w-full min-h-[48px] rounded-2xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-bold text-sm flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign in with Google</span>
          </button>

          {!envInfo.isFile && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={signInWithGoogleRedirect}
                className="w-full min-h-[40px] rounded-xl border border-slate-700 hover:border-cyan-400/50 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Try Redirect Login</span>
              </button>
              <a
                href={envInfo.href}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[40px] rounded-xl border border-slate-700 hover:border-cyan-400/50 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{envInfo.isEmbedded ? 'Open in Chrome' : 'Open Full Tab'}</span>
              </a>
            </div>
          )}
        </div>

        {onBackToCustomer && (
          <button
            type="button"
            onClick={onBackToCustomer}
            className="w-full min-h-[42px] rounded-2xl border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Go to Customer Ordering Website</span>
          </button>
        )}

        <p className="text-xs text-slate-500 text-center">
          Connected to Firebase project {firebaseConfig.projectId}
        </p>
      </div>
    </div>
  );
};
