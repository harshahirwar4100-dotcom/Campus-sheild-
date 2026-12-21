import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Copy, Database, Download, Palette, RotateCcw, Smartphone, X } from 'lucide-react';
import { LogoMark } from './Logo';

interface BrandAndDbStudioProps {
  onClose: () => void;
}

const UI_ICONS = [
  'home',
  'scan',
  'history',
  'profile',
  'calendar',
  'check-in',
  'alert',
  'export',
  'settings',
  'qr',
  'camera',
  'location',
];

const LOGO_ASSETS = [
  { label: 'Icon Only', file: '/brand/smartattend-icon.svg', bg: 'light' },
  { label: 'Horizontal · Light', file: '/brand/smartattend-horizontal-light.svg', bg: 'light', wide: true },
  { label: 'Horizontal · Dark', file: '/brand/smartattend-horizontal-dark.svg', bg: 'dark', wide: true },
  { label: 'Monochrome · Dark', file: '/brand/smartattend-monochrome-dark.svg', bg: 'light' },
  { label: 'Monochrome · Light', file: '/brand/smartattend-monochrome-light.svg', bg: 'dark' },
  { label: 'App Icon (1024)', file: '/brand/smartattend-app-icon-1024.svg', bg: 'light' },
  { label: 'iOS Full-Bleed (1024)', file: '/brand/smartattend-ios-icon-1024.svg', bg: 'light' },
  { label: 'Android Adaptive FG', file: '/brand/smartattend-android-adaptive-fg.svg', bg: 'indigo' },
  { label: 'Android Adaptive BG', file: '/brand/smartattend-android-adaptive-bg.svg', bg: 'light' },
];

const SQL_DOCS = [
  { id: 'arch', label: 'architecture_and_credentials.md', path: '/database/smartattend/architecture_and_credentials.md' },
  { id: 'v3', label: 'v3_two_portals_seed_and_rls.sql', path: '/database/smartattend/v3_two_portals_seed_and_rls.sql' },
  { id: 'schema', label: 'schema.sql', path: '/database/smartattend/schema.sql' },
  { id: 'v2', label: 'v2_enterprise_features.sql', path: '/database/smartattend/v2_enterprise_features.sql' },
  { id: 'api', label: 'api_and_jobs.md', path: '/database/smartattend/api_and_jobs.md' },
  { id: 'parents', label: 'parents_and_alerts.sql', path: '/database/smartattend/parents_and_alerts.sql' },
  { id: 'seed', label: 'seed.sql (20 students)', path: '/database/smartattend/seed.sql' },
  { id: 'queries', label: 'queries.sql', path: '/database/smartattend/queries.sql' },
  { id: 'er', label: 'er-diagram.md', path: '/database/smartattend/er-diagram.md' },
];

const ANDROID_DOCS = [
  { id: 'guide', label: 'ANDROID_APK_GUIDE.md', path: '/android/ANDROID_APK_GUIDE.md' },
  { id: 'cap-ts', label: 'capacitor.config.ts', path: '/android/capacitor.config.ts' },
  { id: 'manifest', label: 'AndroidManifest.xml', path: '/android/AndroidManifest.xml' },
  { id: 'gradle', label: 'app-build.gradle', path: '/android/app-build.gradle' },
  { id: 'main', label: 'MainActivity.java', path: '/android/MainActivity.java' },
  { id: 'rules', label: 'data_extraction_rules.xml', path: '/android/data_extraction_rules.xml' },
  { id: 'proguard', label: 'proguard-rules.pro', path: '/android/proguard-rules.pro' },
  { id: 'bridge', label: 'capacitor-native-bridge.ts', path: '/android/capacitor-native-bridge.ts' },
];

const COLOR_SWATCHES = [
  { name: 'Royal Indigo', hex: '#4F46E5' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Deep Navy', hex: '#0F172A' },
  { name: 'Emerald Present', hex: '#10B981' },
  { name: 'Soft Gold', hex: '#F59E0B' },
  { name: 'Off-White Canvas', hex: '#F6F7FB' },
];

export function BrandAndDbStudio({ onClose }: BrandAndDbStudioProps) {
  const [tab, setTab] = useState<'brand' | 'database' | 'android'>('brand');
  const [animKey, setAnimKey] = useState(0);
  const [sqlTab, setSqlTab] = useState('schema');
  const [androidTab, setAndroidTab] = useState('guide');
  const [sqlContent, setSqlContent] = useState<string>('Loading...');
  const [androidContent, setAndroidContent] = useState<string>('Loading...');
  const [tokensJson, setTokensJson] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string>('');

  useEffect(() => {
    fetch('/brand/design-tokens.json')
      .then((r) => r.text())
      .then(setTokensJson)
      .catch(() => setTokensJson(''));
  }, []);

  useEffect(() => {
    if (tab !== 'database') return;
    const doc = SQL_DOCS.find((d) => d.id === sqlTab);
    if (!doc) return;
    setSqlContent('Loading...');
    fetch(doc.path)
      .then((r) => r.text())
      .then(setSqlContent)
      .catch(() => setSqlContent('Could not load file.'));
  }, [tab, sqlTab]);

  useEffect(() => {
    if (tab !== 'android') return;
    const doc = ANDROID_DOCS.find((d) => d.id === androidTab);
    if (!doc) return;
    setAndroidContent('Loading...');
    fetch(doc.path)
      .then((r) => r.text())
      .then(setAndroidContent)
      .catch(() => setAndroidContent('Could not load file.'));
  }, [tab, androidTab]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const activeSqlDoc = SQL_DOCS.find((d) => d.id === sqlTab) || SQL_DOCS[0];
  const activeAndroidDoc = ANDROID_DOCS.find((d) => d.id === androidTab) || ANDROID_DOCS[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-0 backdrop-blur-sm sm:p-4">
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="surface-card flex h-full max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4 sm:px-6 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <LogoMark size={32} />
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F172A] sm:text-lg dark:text-white">
                SmartAttend Brand Identity & Database Kit
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Downloadable SVGs, design tokens, PostgreSQL SQL, and Capacitor Android APK configs
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTab('brand')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                  tab === 'brand'
                    ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
                Brand & Icons
              </button>
              <button
                type="button"
                onClick={() => setTab('database')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                  tab === 'database'
                    ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Database className="h-3.5 w-3.5" />
                PostgreSQL / SQL
              </button>
              <button
                type="button"
                onClick={() => setTab('android')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                  tab === 'android'
                    ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                Android APK
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="Close kit"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-6">
          {tab === 'brand' ? (
            <div className="space-y-8">
              {/* Animated Logo Showcase */}
              <div className="flex flex-col items-center justify-between gap-6 rounded-3xl bg-[#0F172A] p-6 text-white sm:flex-row sm:px-8">
                <div className="flex items-center gap-5">
                  <LogoMark key={animKey} size={88} animateDraw />
                  <div>
                    <h3 className="font-display text-lg font-semibold">
                      Animated Logo (2.0s · ease-out)
                    </h3>
                    <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-300">
                      Shield draws in, scan corners snap tight, face fades in, and the emerald check pops with a subtle burst ring.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAnimKey((k) => k + 1)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white/10 px-4 text-xs font-semibold text-white transition hover:bg-white/20"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Replay
                  </button>
                  <a
                    href="/brand/smartattend-animated.svg"
                    download
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 text-xs font-semibold text-white transition hover:bg-[#4338CA]"
                  >
                    <Download className="h-4 w-4" />
                    SVG
                  </a>
                </div>
              </div>

              {/* Logo Variants */}
              <div>
                <h3 className="mb-3 font-display text-sm font-semibold text-[#0F172A] dark:text-white">
                  Logo & App Icon Variants
                </h3>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {LOGO_ASSETS.map((asset) => (
                    <div
                      key={asset.file}
                      className={`flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 p-4 dark:border-slate-800 ${
                        asset.wide ? 'sm:col-span-2 lg:col-span-1' : ''
                      }`}
                    >
                      <div
                        className={`flex h-28 items-center justify-center rounded-xl p-4 ${
                          asset.bg === 'dark'
                            ? 'bg-[#0F172A]'
                            : asset.bg === 'indigo'
                              ? 'bg-gradient-to-br from-[#4F46E5] to-[#7C3AED]'
                              : 'bg-slate-100/90 dark:bg-slate-800/70'
                        }`}
                      >
                        <img
                          src={asset.file}
                          alt={asset.label}
                          className={`${asset.wide ? 'h-12 max-w-full' : 'h-20 w-20'} object-contain`}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-medium text-[#0F172A] dark:text-white">
                          {asset.label}
                        </span>
                        <a
                          href={asset.file}
                          download
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Download className="h-3 w-3" />
                          SVG
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 12 UI Icons */}
              <div>
                <h3 className="mb-3 font-display text-sm font-semibold text-[#0F172A] dark:text-white">
                  UI Icon Set (24px · 1.75px rounded stroke)
                </h3>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                  {UI_ICONS.map((name) => (
                    <a
                      key={name}
                      href={`/brand/icons/${name}.svg`}
                      download
                      className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-center transition hover:border-[#4F46E5] dark:border-slate-800 dark:bg-slate-900"
                    >
                      <img
                        src={`/brand/icons/${name}.svg`}
                        alt={`${name} icon`}
                        className="h-6 w-6 dark:invert"
                      />
                      <span className="text-[11px] font-medium capitalize text-slate-600 dark:text-slate-300">
                        {name.replace('-', ' ')}
                      </span>
                    </a>
                  ))}
                </div>
              </div>

              {/* Color Swatches & Design Tokens */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold text-[#0F172A] dark:text-white">
                    Design Tokens
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyText('tokens', tokensJson)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-100 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {copiedKey === 'tokens' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedKey === 'tokens' ? 'Copied' : 'Copy JSON'}
                    </button>
                    <a
                      href="/brand/design-tokens.json"
                      download
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 text-xs font-semibold text-white dark:bg-[#4F46E5]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      JSON
                    </a>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {COLOR_SWATCHES.map((swatch) => (
                    <div
                      key={swatch.hex}
                      className="overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800"
                    >
                      <div className="h-12 w-full" style={{ backgroundColor: swatch.hex }} />
                      <div className="p-2.5">
                        <p className="text-[11px] font-semibold text-[#0F172A] dark:text-white">
                          {swatch.name}
                        </p>
                        <p className="font-mono text-[10px] text-slate-500">{swatch.hex}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : tab === 'database' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
                  {SQL_DOCS.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setSqlTab(doc.id)}
                      className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                        sqlTab === doc.id
                          ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {doc.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText('sql', sqlContent)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {copiedKey === 'sql' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === 'sql' ? 'Copied' : 'Copy'}
                  </button>
                  <a
                    href={activeSqlDoc.path}
                    download
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#4F46E5] px-3.5 text-xs font-semibold text-white hover:bg-[#4338CA]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                </div>
              </div>

              <pre className="max-h-[60vh] overflow-auto rounded-2xl bg-[#0F172A] p-5 font-mono text-xs leading-relaxed text-slate-100">
                {sqlContent}
              </pre>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
                  {ANDROID_DOCS.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setAndroidTab(doc.id)}
                      className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                        androidTab === doc.id
                          ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {doc.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText('android', androidContent)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {copiedKey === 'android' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === 'android' ? 'Copied' : 'Copy'}
                  </button>
                  <a
                    href={activeAndroidDoc.path}
                    download
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#4F46E5] px-3.5 text-xs font-semibold text-white hover:bg-[#4338CA]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                </div>
              </div>

              <pre className="max-h-[60vh] overflow-auto rounded-2xl bg-[#0F172A] p-5 font-mono text-xs leading-relaxed text-slate-100">
                {androidContent}
              </pre>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
