import { motion } from 'framer-motion';

interface LogoMarkProps {
  size?: number;
  animateDraw?: boolean;
  className?: string;
}

/**
 * SmartAttend flat vector shield emblem:
 * Royal indigo (#4F46E5) to violet (#7C3AED) shield, soft gold highlight,
 * four rounded face-scan corner brackets framing a minimal symmetrical face,
 * and an emerald (#10B981) check badge. Readable down to 16px.
 */
export function LogoMark({ size = 36, animateDraw = false, className = '' }: LogoMarkProps) {
  const shieldPath =
    'M32 5.5L11 13.5V29.5C11 43.2 20.1 54.4 32 58.5C43.9 54.4 53 43.2 53 29.5V13.5L32 5.5Z';
  const cornersPath =
    'M21.5 25V22.5C21.5 21.12 22.62 20 24 20H26.5M37.5 20H40C41.38 20 42.5 21.12 42.5 22.5V25M42.5 35.5V38C42.5 39.38 41.38 40.5 40 40.5H37.5M26.5 40.5H24C22.62 40.5 21.5 39.38 21.5 38V35.5';
  const smilePath = 'M28.2 33.4C29.4 34.9 30.6 35.6 32 35.6C33.4 35.6 34.6 34.9 35.8 33.4';
  const checkPath = 'M40.6 43.6L42.9 45.9L47.5 41.1';

  if (animateDraw) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-label="SmartAttend logo"
      >
        <defs>
          <linearGradient id="saMarkAnimGrad" x1="10" y1="6" x2="54" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4F46E5" />
            <stop offset="60%" stopColor="#6D28D9" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
          <linearGradient id="saMarkAnimGold" x1="16" y1="6" x2="48" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* 1. Shield fill fades in as outline completes */}
        <motion.path
          d={shieldPath}
          fill="url(#saMarkAnimGrad)"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.45, delay: 0.55, ease: [0.16, 1, 0.3, 1] }}
        />
        <motion.path
          d="M32 5.5L11 13.5V20C17 15.6 24.4 13.5 32 13.5C39.6 13.5 47 15.6 53 20V13.5L32 5.5Z"
          fill="url(#saMarkAnimGold)"
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.28 }}
          transition={{ duration: 0.4, delay: 0.72, ease: 'easeOut' }}
        />
        <motion.path
          d={shieldPath}
          stroke="#818CF8"
          strokeWidth="2"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
        />
        {/* 2. Scan corners snap in */}
        <motion.path
          d={cornersPath}
          stroke="#FFFFFF"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ opacity: 0, scale: 1.24 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.36, delay: 0.72, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: '32px 30px' }}
        />
        {/* 3. Minimal face fades in */}
        <motion.g
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.35, delay: 1.05, ease: 'easeOut' }}
        >
          <circle cx="28.3" cy="27.6" r="1.75" fill="#FFFFFF" />
          <circle cx="35.7" cy="27.6" r="1.75" fill="#FFFFFF" />
          <path d={smilePath} stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
        </motion.g>
        {/* 4. Green burst ring + check pop (completes at ~2.0s) */}
        <motion.circle
          cx="44"
          cy="43.5"
          r="9.5"
          stroke="#10B981"
          strokeWidth="1.8"
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: [0, 0.9, 0], scale: [0.7, 1.65] }}
          transition={{ duration: 0.55, delay: 1.42, ease: 'easeOut' }}
          style={{ transformOrigin: '44px 43.5px' }}
        />
        <motion.g
          initial={{ opacity: 0, scale: 0.2 }}
          animate={{ opacity: 1, scale: [0.2, 1.12, 1] }}
          transition={{ duration: 0.4, delay: 1.32, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: '44px 43.5px' }}
        >
          <circle cx="44" cy="43.5" r="8" fill="#10B981" stroke="#FFFFFF" strokeWidth="2" />
          <motion.path
            d={checkPath}
            stroke="#FFFFFF"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.3, delay: 1.48, ease: 'easeOut' }}
          />
        </motion.g>
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="SmartAttend logo"
    >
      <defs>
        <linearGradient id="saMarkStaticGrad" x1="10" y1="6" x2="54" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="60%" stopColor="#6D28D9" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>
        <linearGradient id="saMarkStaticGold" x1="16" y1="6" x2="48" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={shieldPath} fill="url(#saMarkStaticGrad)" />
      <path
        d="M32 5.5L11 13.5V20C17 15.6 24.4 13.5 32 13.5C39.6 13.5 47 15.6 53 20V13.5L32 5.5Z"
        fill="url(#saMarkStaticGold)"
        opacity="0.28"
      />
      <path
        d={cornersPath}
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="28.3" cy="27.6" r="1.75" fill="#FFFFFF" />
      <circle cx="35.7" cy="27.6" r="1.75" fill="#FFFFFF" />
      <path d={smilePath} stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
      <circle cx="44" cy="43.5" r="8" fill="#10B981" stroke="#FFFFFF" strokeWidth="2" />
      <path
        d={checkPath}
        stroke="#FFFFFF"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
