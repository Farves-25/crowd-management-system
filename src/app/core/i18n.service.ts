import { Injectable, computed, effect, signal } from '@angular/core';

export type Lang = 'en' | 'ar';

const EN = {
  appTitle: 'Crowd Solutions',
  overview: 'Overview',
  crowdEntries: 'Crowd Entries',
  logout: 'Logout',
  today: 'Today',
  occupancy: 'Occupancy',
  liveOccupancy: 'Live Occupancy',
  peakOccupancy: 'Peak Occupancy',
  todaysFootfall: "Today's Footfall",
  footfall: 'Footfall',
  avgDwellTime: 'Avg Dwell Time',
  moreThanYesterday: 'More than yesterday',
  lessThanYesterday: 'Less than yesterday',
  sameAsYesterday: 'Same as yesterday',
  moreThanPrevDay: 'More than previous day',
  lessThanPrevDay: 'Less than previous day',
  sameAsPrevDay: 'Same as previous day',
  noComparison: 'No data to compare',
  comparing: 'Comparing…',
  overallOccupancy: 'Overall Occupancy',
  count: 'Count',
  time: 'Time',
  live: 'LIVE',
  demographics: 'Demographics',
  chartOfDemographics: 'Chart of Demographics',
  demographicsAnalysis: 'Demographics Analysis',
  totalCrowd: 'Total Crowd',
  males: 'Males',
  females: 'Females',
  male: 'Male',
  female: 'Female',
  noData: 'No data',
  noDataPeriod: 'Nothing recorded for this period.',
  name: 'Name',
  sex: 'Sex',
  entry: 'Entry',
  exit: 'Exit',
  dwellTime: 'Dwell Time',
  noEntries: 'No entries found',
  noEntriesHint: 'No visitors were recorded for this site on the selected day.',
  alerts: 'Alerts',
  noAlerts: 'No alerts yet',
  noAlertsHint: 'Entry and exit alerts for this site appear here in real time.',
  entered: 'Entered',
  exited: 'Exited',
  activity: 'Activity',
  visitor: 'Visitor',
  unknownZone: 'Unknown zone',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  close: 'Close',
  clearAll: 'Clear all',
  retry: 'Retry',
  refresh: 'Refresh',
  loadFailed: "Couldn't load",
  entriesFailed: 'Could not load crowd entries.',
  sitesFailed: 'Could not load sites.',
  loadingSites: 'Loading sites…',
  slow: 'The analytics service is taking longer than usual. Results will appear as soon as they are ready.',
  noActivity:
    'No crowd activity has been recorded for this day. Pick an earlier date to explore historical data.',
  offline: 'Live updates are disconnected. Reconnecting…',
  welcome1: 'Welcome to the',
  welcome2: 'Crowd Management System',
  loginId: 'Log In',
  password: 'Password',
  login: 'Login',
  signingIn: 'Signing in…',
  emailRequired: 'Email is required.',
  emailInvalid: 'Enter a valid email address.',
  passwordRequired: 'Password is required.',
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  sessionEnded: 'Your session has ended. Please sign in again.',
  openMenu: 'Toggle menu',
  site: 'Site',
  selectDate: 'Select date',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  page: 'Page',
  language: 'Language',
  unitH: 'h',
  unitMin: 'min',
  unitSec: 'sec',
};

export type I18nKey = keyof typeof EN;

const AR: Record<I18nKey, string> = {
  appTitle: 'حلول الحشود',
  overview: 'نظرة عامة',
  crowdEntries: 'سجلات الحشود',
  logout: 'تسجيل الخروج',
  today: 'اليوم',
  occupancy: 'الإشغال',
  liveOccupancy: 'الإشغال المباشر',
  peakOccupancy: 'ذروة الإشغال',
  todaysFootfall: 'عدد الزوار اليوم',
  footfall: 'عدد الزوار',
  avgDwellTime: 'متوسط مدة البقاء',
  moreThanYesterday: 'أكثر من الأمس',
  lessThanYesterday: 'أقل من الأمس',
  sameAsYesterday: 'مثل الأمس',
  moreThanPrevDay: 'أكثر من اليوم السابق',
  lessThanPrevDay: 'أقل من اليوم السابق',
  sameAsPrevDay: 'مثل اليوم السابق',
  noComparison: 'لا توجد بيانات للمقارنة',
  comparing: 'جارٍ المقارنة…',
  overallOccupancy: 'الإشغال العام',
  count: 'العدد',
  time: 'الوقت',
  live: 'مباشر',
  demographics: 'التركيبة السكانية',
  chartOfDemographics: 'مخطط التركيبة السكانية',
  demographicsAnalysis: 'تحليل التركيبة السكانية',
  totalCrowd: 'إجمالي الحشد',
  males: 'ذكور',
  females: 'إناث',
  male: 'ذكر',
  female: 'أنثى',
  noData: 'لا توجد بيانات',
  noDataPeriod: 'لم يتم تسجيل أي شيء لهذه الفترة.',
  name: 'الاسم',
  sex: 'الجنس',
  entry: 'الدخول',
  exit: 'الخروج',
  dwellTime: 'مدة البقاء',
  noEntries: 'لا توجد سجلات',
  noEntriesHint: 'لم يتم تسجيل أي زوار لهذا الموقع في اليوم المحدد.',
  alerts: 'التنبيهات',
  noAlerts: 'لا توجد تنبيهات بعد',
  noAlertsHint: 'تظهر تنبيهات الدخول والخروج لهذا الموقع هنا مباشرة.',
  entered: 'دخل',
  exited: 'خرج',
  activity: 'نشاط',
  visitor: 'زائر',
  unknownZone: 'منطقة غير معروفة',
  high: 'عالي',
  medium: 'متوسط',
  low: 'منخفض',
  close: 'إغلاق',
  clearAll: 'مسح الكل',
  retry: 'إعادة المحاولة',
  refresh: 'تحديث',
  loadFailed: 'تعذر تحميل',
  entriesFailed: 'تعذر تحميل سجلات الحشود.',
  sitesFailed: 'تعذر تحميل المواقع.',
  loadingSites: 'جارٍ تحميل المواقع…',
  slow: 'تستغرق خدمة التحليلات وقتًا أطول من المعتاد. ستظهر النتائج فور جاهزيتها.',
  noActivity: 'لم يتم تسجيل أي نشاط لهذا اليوم. اختر تاريخًا سابقًا لاستعراض البيانات التاريخية.',
  offline: 'التحديثات المباشرة غير متصلة. جارٍ إعادة الاتصال…',
  welcome1: 'مرحبًا بك في',
  welcome2: 'نظام إدارة الحشود',
  loginId: 'تسجيل الدخول',
  password: 'كلمة المرور',
  login: 'دخول',
  signingIn: 'جارٍ تسجيل الدخول…',
  emailRequired: 'البريد الإلكتروني مطلوب.',
  emailInvalid: 'أدخل بريدًا إلكترونيًا صالحًا.',
  passwordRequired: 'كلمة المرور مطلوبة.',
  showPassword: 'إظهار كلمة المرور',
  hidePassword: 'إخفاء كلمة المرور',
  sessionEnded: 'انتهت جلستك. يرجى تسجيل الدخول مرة أخرى.',
  openMenu: 'تبديل القائمة',
  site: 'الموقع',
  selectDate: 'اختر التاريخ',
  previousPage: 'الصفحة السابقة',
  nextPage: 'الصفحة التالية',
  page: 'صفحة',
  language: 'اللغة',
  unitH: ' س',
  unitMin: ' د',
  unitSec: ' ث',
};

const STORAGE_KEY = 'cms.lang';

/** English / Arabic UI strings with right-to-left layout for Arabic. */
@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly lang = signal<Lang>(this.readStored());
  readonly isRtl = computed(() => this.lang() === 'ar');
  /** Locale for Intl formatting (Arabic text, Latin digits for data readability). */
  readonly locale = computed(() => (this.lang() === 'ar' ? 'ar-u-nu-latn' : 'en-US'));

  constructor() {
    effect(() => {
      const lang = this.lang();
      document.documentElement.lang = lang;
      document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
      try {
        localStorage.setItem(STORAGE_KEY, lang);
      } catch {
        /* ignore */
      }
    });
  }

  /** Translates a key. Reads the `lang` signal, so templates and computeds update on switch. */
  t(key: I18nKey): string {
    return (this.lang() === 'ar' ? AR : EN)[key];
  }

  set(lang: Lang): void {
    this.lang.set(lang);
  }

  private readStored(): Lang {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'ar' ? 'ar' : 'en';
    } catch {
      return 'en';
    }
  }
}
