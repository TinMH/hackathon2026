// Đa ngôn ngữ cho web: tiếng Việt mặc định, tiếng Anh tùy chọn. Mỗi nhóm trang một namespace
// trong locales/<lang>/<ns>.json; khóa được kiểm tra kiểu theo bản tiếng Việt.
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import viCommon from './locales/vi/common.json';
import viLanding from './locales/vi/landing.json';
import viReview from './locales/vi/review.json';
import viRuns from './locales/vi/runs.json';
import enCommon from './locales/en/common.json';
import enLanding from './locales/en/landing.json';
import enReview from './locales/en/review.json';
import enRuns from './locales/en/runs.json';

export const LANGS = ['vi', 'en'] as const;
export type Lang = (typeof LANGS)[number];

const STORAGE_KEY = 'bark.lang';

export const resources = {
  vi: { common: viCommon, landing: viLanding, review: viReview, runs: viRuns },
  en: { common: enCommon, landing: enLanding, review: enReview, runs: enRuns },
} as const;

function savedLang(): Lang {
  const v = localStorage.getItem(STORAGE_KEY);
  return v === 'en' ? 'en' : 'vi';
}

/** Mã locale cho Intl (số, tiền, ngày giờ) theo ngôn ngữ đang chọn. */
export function intlLocale(lang: string = i18n.language): string {
  return lang === 'en' ? 'en-US' : 'vi-VN';
}

i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng;
  localStorage.setItem(STORAGE_KEY, lng);
});

void i18n.use(initReactI18next).init({
  resources,
  lng: savedLang(),
  fallbackLng: 'vi',
  defaultNS: 'common',
  ns: ['common', 'landing', 'review', 'runs'],
  interpolation: { escapeValue: false },
  returnNull: false,
});

document.documentElement.lang = i18n.language;

export default i18n;
