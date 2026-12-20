import { useState } from 'react';
import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { Phone, RotateCcw, ShieldCheck } from 'lucide-react';
import { LogoMark } from './Logo';
import type { UserProfile } from '../types';

interface DigitalIdCardProps {
  user: UserProfile;
  userEmail: string;
  emergencyContact?: string;
}

export function DigitalIdCard({
  user,
  userEmail,
  emergencyContact = 'Campus Helpdesk · +91 1800-000-2026',
}: DigitalIdCardProps) {
  const [flipped, setFlipped] = useState(false);
  const validUntil = `June ${new Date().getFullYear() + 2}`;
  const qrPayload = JSON.stringify({
    app: 'SmartAttend',
    studentId: user.studentId || 'STU-PENDING',
    name: user.displayName,
    rollNo: user.rollNo || '',
    dept: user.department || '',
  });

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between px-1">
        <h3 className="font-display text-base font-semibold text-[#0F172A] dark:text-white">
          Digital Student ID
        </h3>
        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F46E5] transition hover:opacity-80 dark:text-indigo-400"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>{flipped ? 'Show Front' : 'Flip Card'}</span>
        </button>
      </div>

      <div
        role="button"
        tabIndex={0}
        onClick={() => setFlipped((f) => !f)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setFlipped((f) => !f);
        }}
        className="mx-auto w-full max-w-md cursor-pointer [perspective:1200px]"
      >
        <motion.div
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="relative h-56 w-full [transform-style:preserve-3d]"
        >
          {/* Front */}
          <div className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#4F46E5] p-5 text-white shadow-xl [backface-visibility:hidden]">
            <div className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full bg-[#10B981]/20 blur-2xl" />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <LogoMark size={28} />
                <div>
                  <p className="font-display text-sm font-semibold leading-none">SmartAttend</p>
                  <p className="text-[10px] text-indigo-200">Verified Campus Identity</p>
                </div>
              </div>
              <span className="font-mono text-[11px] font-semibold text-[#F59E0B]">
                VALID {validUntil.toUpperCase()}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border-2 border-white/25 bg-white/10">
                {user.avatarThumb ? (
                  <img src={user.avatarThumb} alt={user.displayName} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-display text-2xl font-bold text-white">
                    {user.displayName.charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-lg font-semibold leading-tight">
                  {user.displayName}
                </p>
                <p className="mt-1 font-mono text-xs text-emerald-300">
                  {user.studentId || 'STU-PENDING'}
                </p>
                <p className="mt-1 truncate text-xs text-slate-200">
                  {user.course || user.department || 'College Student'}
                </p>
                <p className="text-[11px] text-indigo-200">
                  {user.year || '—'} · Sec {user.section || 'A'}
                  {user.rollNo ? ` · Roll ${user.rollNo}` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-indigo-100/80">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
                {user.faceEnrolled ? 'Biometric Active' : 'Pending Face ID'}
              </span>
              <span className="truncate">{userEmail}</span>
            </div>
          </div>

          {/* Back */}
          <div className="absolute inset-0 flex items-center justify-between gap-4 rounded-3xl bg-gradient-to-br from-[#0F172A] to-[#1E293B] p-5 text-white shadow-xl [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <div className="space-y-3 text-xs">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Emergency Contact</p>
                <p className="mt-0.5 flex items-center gap-1.5 font-medium text-white">
                  <Phone className="h-3.5 w-3.5 text-[#F59E0B]" />
                  {emergencyContact}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Institution Policy</p>
                <p className="mt-0.5 max-w-[200px] leading-relaxed text-slate-300">
                  Present QR code during authorized backup verification. Protected under DPDP Act 2023.
                </p>
              </div>
            </div>

            <div className="shrink-0 rounded-2xl bg-white p-2.5">
              <QRCodeSVG value={qrPayload} size={96} level="M" fgColor="#0F172A" />
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
