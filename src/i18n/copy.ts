import type { AppSection, LanguageCode } from '../types/restaurant';

export interface NavItemConfig {
  id: AppSection;
  labelEn: string;
  labelUr: string;
  descEn: string;
  descUr: string;
}

export const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'monitor',
    labelEn: 'Live Monitor',
    labelUr: 'مکمل مانیٹرنگ',
    descEn: 'Connected apps, live sales & restaurant overview',
    descUr: 'کنیکٹڈ ایپس، لائیو سیلز اور ریسٹورنٹ کا جائزہ',
  },
  {
    id: 'orders',
    labelEn: 'Orders',
    labelUr: 'تمام آرڈرز',
    descEn: 'All Counter, Waiter, Web & WhatsApp orders',
    descUr: 'کاؤنٹر، ویٹر، ویب اور واٹس ایپ کے تمام آرڈرز',
  },
  {
    id: 'operations',
    labelEn: 'Counter & Waiter',
    labelUr: 'کاؤنٹر اور ویٹر',
    descEn: 'POS terminals, print logs, waiters & floor tables',
    descUr: 'کاؤنٹر کا کام، پرنٹ لاگز، ویٹر کی کارکردگی اور ٹیبلز',
  },
  {
    id: 'riders',
    labelEn: 'Riders & COD',
    labelUr: 'رائیڈرز اور کیش',
    descEn: 'Live delivery dispatch, SOS & COD settlement',
    descUr: 'لائیو ڈیلیوری، رائیڈرز اور کیش سیٹلمنٹ',
  },
  {
    id: 'accounts',
    labelEn: 'Accounts',
    labelUr: 'اکاؤنٹس اور ڈیٹیل',
    descEn: 'Staff Gmail access, customers, Khata & attendance',
    descUr: 'سٹاف اکاؤنٹس، کسٹمرز، کھاتہ اور حاضری کی مکمل تفصیل',
  },
  {
    id: 'catalog',
    labelEn: 'Menu & Stock',
    labelUr: 'مینو اور سٹاک',
    descEn: 'Live dish availability synced to all apps & stock',
    descUr: 'ڈشز کی دستیابی اور کچن انوینٹری',
  },
  {
    id: 'finance',
    labelEn: 'Finance & Settings',
    labelUr: 'فنانس اور سیٹنگز',
    descEn: '4-department sales, expenses, cash & app config',
    descUr: 'اخراجات، 4 ڈیپارٹمنٹ رپورٹس، کیش اور ریسٹورنٹ سیٹنگز',
  },
];

export function t(lang: LanguageCode, en: string, ur: string): string {
  return lang === 'ur' ? ur : en;
}
