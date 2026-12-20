import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { LogoMark } from './Logo';

interface SplashScreenProps {
  onComplete: () => void;
}

export function SplashScreen({ onComplete }: SplashScreenProps) {
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const delay = prefersReduced ? 350 : 2100;
    const timer = window.setTimeout(onComplete, delay);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <motion.div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0F172A] text-white"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="relative flex flex-col items-center gap-6">
        <div className="relative flex items-center justify-center">
          <motion.div
            className="absolute h-28 w-28 rounded-full bg-[#4F46E5]/25 blur-2xl"
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1.15, opacity: 1 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          />
          <LogoMark size={84} animateDraw />
        </div>

        <motion.div
          className="text-center"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.65, ease: [0.16, 1, 0.3, 1] }}
        >
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
            CampusShield
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Smart College Attendance
          </p>
        </motion.div>

        <motion.div
          className="h-0.5 w-24 overflow-hidden rounded-full bg-slate-800"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.45 }}
        >
          <motion.div
            className="h-full bg-gradient-to-r from-[#4F46E5] to-[#10B981]"
            initial={{ x: '-100%' }}
            animate={{ x: '0%' }}
            transition={{ duration: 1.0, delay: 0.35, ease: [0.16, 1, 0.3, 1] }}
          />
        </motion.div>
      </div>
    </motion.div>
  );
}
