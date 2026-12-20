import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AlertLanguage } from '../types';

const TRANSLATIONS: Record<AlertLanguage, Record<string, string>> = {
  en: {
    appName: 'SmartAttend',
    home: 'Home',
    scan: 'Scan',
    history: 'History',
    leave: 'Leave',
    manage: 'Manage',
    parent: 'Children',
    profile: 'Profile',
    markAttendance: 'Mark Attendance',
    lowAttendanceWarning: 'Low Attendance Warning',
    offlineBanner: 'Offline: scans encrypted locally & will sync automatically',
    pendingSync: 'pending sync',
    syncNow: 'Sync Now',
    present: 'Present',
    absent: 'Absent',
    late: 'Late',
    excused: 'Excused',
    leaveStatus: 'Leave',
    streak: 'Streak',
    total: 'Total',
    editedBadge: 'Edited',
    activeClasses: 'Active Classes',
    goodMorning: 'Good morning',
    goodAfternoon: 'Good afternoon',
    goodEvening: 'Good evening',
    weeklyInsightTitle: 'Weekly Attendance Insight',
    idCardTitle: 'Digital Student ID',
    flipCard: 'Tap to flip card',
    badgesTitle: 'Streaks & Badges',
    dpdpConsentTitle: 'Biometric Data Consent (DPDP Act 2023)',
    privacyCenter: 'Privacy & Biometric Data',
    withdrawConsent: 'Withdraw Consent & Delete Face Data',
    exportMyData: 'Export My Data (JSON)',
    qrBackup: 'QR Backup Scan',
    manualApproval: 'Request Manual Approval',
    testChecklist: 'Field Test Checklist',
    darkMode: 'Dark Mode',
    lightMode: 'Light Mode',
    signOut: 'Sign Out',
    language: 'Language',
  },
  hi: {
    appName: 'स्मार्टअटेंड',
    home: 'होम',
    scan: 'स्कैन',
    history: 'इतिहास',
    leave: 'छुट्टी',
    manage: 'प्रबंधन',
    parent: 'बच्चे',
    profile: 'प्रोफ़ाइल',
    markAttendance: 'उपस्थिति दर्ज करें',
    lowAttendanceWarning: 'कम उपस्थिति चेतावनी',
    offlineBanner: 'ऑफ़लाइन: स्कैन सुरक्षित रूप से सहेजा गया है, ऑनलाइन होने पर स्वतः सिंक होगा',
    pendingSync: 'सिंक शेष',
    syncNow: 'अभी सिंक करें',
    present: 'उपस्थित',
    absent: 'अनुपस्थित',
    late: 'विलंब',
    excused: 'स्वीकृत',
    leaveStatus: 'अवकाश',
    streak: 'लगातार दिन',
    total: 'कुल',
    editedBadge: 'संशोधित',
    activeClasses: 'सक्रिय कक्षाएँ',
    goodMorning: 'सुप्रभात',
    goodAfternoon: 'नमस्कार',
    goodEvening: 'शुभ संध्या',
    weeklyInsightTitle: 'साप्ताहिक उपस्थिति सारांश',
    idCardTitle: 'डिजिटल छात्र पहचान पत्र',
    flipCard: 'पलटने के लिए टैप करें',
    badgesTitle: 'स्ट्रीक और बैज',
    dpdpConsentTitle: 'बायोमेट्रिक डेटा सहमति (DPDP अधिनियम 2023)',
    privacyCenter: 'गोपनीयता और बायोमेट्रिक डेटा',
    withdrawConsent: 'सहमति वापस लें और फेस डेटा हटाएँ',
    exportMyData: 'मेरा डेटा डाउनलोड करें (JSON)',
    qrBackup: 'QR बैकअप स्कैन',
    manualApproval: 'मैनुअल अनुमोदन का अनुरोध करें',
    testChecklist: 'फ़ील्ड परीक्षण चेकलिस्ट',
    darkMode: 'डार्क मोड',
    lightMode: 'लाइट मोड',
    signOut: 'लॉग आउट',
    language: 'भाषा',
  },
};

interface LanguageContextValue {
  lang: AlertLanguage;
  setLang: (l: AlertLanguage) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (k) => k,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AlertLanguage>(() => {
    if (typeof window === 'undefined') return 'en';
    return (window.localStorage.getItem('sa-lang') as AlertLanguage) === 'hi' ? 'hi' : 'en';
  });

  useEffect(() => {
    window.localStorage.setItem('sa-lang', lang);
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = (next: AlertLanguage) => setLangState(next);
  const t = (key: string) => TRANSLATIONS[lang][key] || TRANSLATIONS.en[key] || key;

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
