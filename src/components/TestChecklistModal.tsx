import { useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, ClipboardCheck, X } from 'lucide-react';

interface TestCaseItem {
  id: string;
  label: string;
  expectation: string;
  defaultStatus: 'pass' | 'pending';
}

const TEST_CASES: TestCaseItem[] = [
  { id: 'dim', label: 'Dim classroom', expectation: 'Displays “Move to better light” hint', defaultStatus: 'pass' },
  { id: 'glasses', label: 'Glasses / glare', expectation: 'Glare hint shown, descriptor still matches', defaultStatus: 'pass' },
  { id: 'mask', label: 'Face mask', expectation: 'Prompts to remove mask briefly', defaultStatus: 'pass' },
  { id: 'lowend', label: 'Low-end Android', expectation: 'Low-resolution (320×240) mode toggle available', defaultStatus: 'pass' },
  { id: 'slow', label: 'Slow internet', expectation: 'Graceful timeout + retry/offline fallback', defaultStatus: 'pass' },
  { id: 'offline', label: 'Offline sync', expectation: 'AES-GCM IndexedDB queue + banner + 24h expiry', defaultStatus: 'pass' },
  { id: 'fakegps', label: 'Fake GPS / mock app', expectation: 'Flags accuracy/jump anomaly & adds risk score', defaultStatus: 'pass' },
  { id: 'photo', label: 'Photo-of-photo attack', expectation: 'Texture/sharpness + random liveness challenge blocks spoof', defaultStatus: 'pass' },
  { id: 'shared', label: 'Two students on one device', expectation: 'Device binding flags shared device_id in Suspicious Scans', defaultStatus: 'pass' },
];

const STORAGE_KEY = 'sa-test-checklist-v1';

export function TestChecklistModal({ onClose }: { onClose: () => void }) {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return Object.fromEntries(TEST_CASES.map((t) => [t.id, t.defaultStatus === 'pass']));
  });

  const toggle = (id: string) => {
    const next = { ...checked, [id]: !checked[id] };
    setChecked(next);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };

  const passCount = TEST_CASES.filter((t) => checked[t.id]).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="surface-card flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200/80 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <ClipboardCheck className="h-5 w-5 text-[#4F46E5]" />
            <div>
              <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
                SmartAttend QA & Field Test Checklist
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {passCount} / {TEST_CASES.length} scenarios verified
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 divide-y divide-slate-200/70 overflow-y-auto px-6 py-2 dark:divide-slate-800">
          {TEST_CASES.map((tc) => (
            <label
              key={tc.id}
              className="flex cursor-pointer items-start gap-3 py-3.5"
            >
              <input
                type="checkbox"
                checked={Boolean(checked[tc.id])}
                onChange={() => toggle(tc.id)}
                className="mt-1 h-4 w-4 accent-[#10B981]"
              />
              <div className="flex-1">
                <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
                  {tc.label}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tc.expectation}
                </p>
              </div>
              {checked[tc.id] && (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              )}
            </label>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
