/* =========================================================
   DERA SHANWARI — BILINGUAL DICTIONARY (ENGLISH & URDU)
   ========================================================= */

export const I18N = {
  en: {
    brand: 'Dera Shanwari',
    brandUrdu: 'دیرہ شنواری ریسٹورنٹ',
    nav_overview: 'Dashboard',
    nav_pos: 'Counter & Waiter POS',
    nav_sections: '4 Food Sections',
    nav_orders: 'Live Orders',
    nav_kitchen: 'Kitchen KDS',
    nav_riders: 'Riders & COD',
    nav_rider_app: 'Rider Terminal',
    nav_inventory: 'Inventory & Stock',
    nav_menu: 'Menu & Deals',
    nav_tables: 'Tables & QR',
    nav_parchi: 'Parchi & Printers',
    nav_zreport: 'Z-Report & P&L',
    nav_accounts: 'Accounts',
    nav_permissions: 'Staff & RBAC',
    nav_ai: 'AI Manager',
    nav_audit: 'Audit Log',
    nav_settings: 'Settings',
    signOut: 'Sign Out',
    syncNow: 'Sync Now',
    synced: 'Synced',
    offlineMode: 'Offline Mode',
    localSandbox: 'Local Operational Mode',
    todayOrders: 'Today Orders',
    todayPaidSales: 'Today Paid Sales',
    onlineRiders: 'Online Riders',
    tablesOccupied: 'Tables Occupied',
    pendingProofs: 'payment proofs pending',
    unpaid: 'Unpaid',
    codWithRiders: 'COD with riders',
    recentOrders: 'Recent Live Orders',
    newOrder: 'New POS Order'
  },
  ur: {
    brand: 'دیرہ شنواری',
    brandUrdu: 'Dera Shanwari Restaurant',
    nav_overview: 'ڈیش بورڈ',
    nav_pos: 'کاؤنٹر اور ویٹر پی او ایس',
    nav_sections: 'چار فوڈ سیکشنز',
    nav_orders: 'لائیو آرڈرز',
    nav_kitchen: 'کچن ڈسپلے (KDS)',
    nav_riders: 'رائیڈرز اور کیش',
    nav_rider_app: 'رائیڈر ٹرمینل',
    nav_inventory: 'اسٹاک اور انوینٹری',
    nav_menu: 'مینو اور ڈیلز',
    nav_tables: 'ٹیبلز اور کیو آر',
    nav_parchi: 'پرچی اور پرنٹر',
    nav_zreport: 'زیڈ رپورٹ اور حساب',
    nav_accounts: 'اکاؤنٹس',
    nav_permissions: 'عملہ اور اختیارات',
    nav_ai: 'اے آئی مینیجر',
    nav_audit: 'آڈٹ لاگ',
    nav_settings: 'سیٹنگز',
    signOut: 'سائن آؤٹ',
    syncNow: 'ابھی سنک کریں',
    synced: 'سنک مکمل',
    offlineMode: 'آف لائن موڈ',
    localSandbox: 'لوکل آپریشنل موڈ',
    todayOrders: 'آج کے آرڈرز',
    todayPaidSales: 'آج کی وصول شدہ سیل',
    onlineRiders: 'آن لائن رائیڈرز',
    tablesOccupied: 'مصروف ٹیبلز',
    pendingProofs: 'ادائیگی کی تصدیق باقی',
    unpaid: 'بقایا',
    codWithRiders: 'رائیڈرز کے پاس کیش',
    recentOrders: 'حالیہ لائیو آرڈرز',
    newOrder: 'نیا آرڈر بنائیں'
  }
};

export function t(lang, key) {
  const dict = I18N[lang] || I18N.en;
  return dict[key] || I18N.en[key] || key;
}
