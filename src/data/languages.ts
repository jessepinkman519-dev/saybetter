export type Language = {
  code: string;
  name: string;
  native: string;
  speech: string;
  rtl?: boolean;
};

export const LANGUAGES: Language[] = [
  { code: 'en', name: 'English', native: 'English', speech: 'en-US' },
  { code: 'es', name: 'Spanish', native: 'Español', speech: 'es-ES' },
  { code: 'fr', name: 'French', native: 'Français', speech: 'fr-FR' },
  { code: 'de', name: 'German', native: 'Deutsch', speech: 'de-DE' },
  { code: 'it', name: 'Italian', native: 'Italiano', speech: 'it-IT' },
  { code: 'pt-BR', name: 'Portuguese (Brazil)', native: 'Português', speech: 'pt-BR' },
  { code: 'pt-PT', name: 'Portuguese (Portugal)', native: 'Português', speech: 'pt-PT' },
  { code: 'nl', name: 'Dutch', native: 'Nederlands', speech: 'nl-NL' },
  { code: 'sv', name: 'Swedish', native: 'Svenska', speech: 'sv-SE' },
  { code: 'da', name: 'Danish', native: 'Dansk', speech: 'da-DK' },
  { code: 'no', name: 'Norwegian', native: 'Norsk', speech: 'nb-NO' },
  { code: 'fi', name: 'Finnish', native: 'Suomi', speech: 'fi-FI' },
  { code: 'pl', name: 'Polish', native: 'Polski', speech: 'pl-PL' },
  { code: 'cs', name: 'Czech', native: 'Čeština', speech: 'cs-CZ' },
  { code: 'ro', name: 'Romanian', native: 'Română', speech: 'ro-RO' },
  { code: 'el', name: 'Greek', native: 'Ελληνικά', speech: 'el-GR' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', speech: 'tr-TR' },
  { code: 'uk', name: 'Ukrainian', native: 'Українська', speech: 'uk-UA' },
  { code: 'ru', name: 'Russian', native: 'Русский', speech: 'ru-RU' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', speech: 'hi-IN' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', speech: 'bn-IN' },
  { code: 'ur', name: 'Urdu', native: 'اردو', speech: 'ur-PK', rtl: true },
  { code: 'ar', name: 'Arabic', native: 'العربية', speech: 'ar-SA', rtl: true },
  { code: 'he', name: 'Hebrew', native: 'עברית', speech: 'he-IL', rtl: true },
  { code: 'fa', name: 'Persian', native: 'فارسی', speech: 'fa-IR', rtl: true },
  { code: 'sw', name: 'Swahili', native: 'Kiswahili', speech: 'sw-KE' },
  { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia', speech: 'id-ID' },
  { code: 'ms', name: 'Malay', native: 'Bahasa Melayu', speech: 'ms-MY' },
  { code: 'vi', name: 'Vietnamese', native: 'Tiếng Việt', speech: 'vi-VN' },
  { code: 'th', name: 'Thai', native: 'ไทย', speech: 'th-TH' },
  { code: 'ja', name: 'Japanese', native: '日本語', speech: 'ja-JP' },
  { code: 'ko', name: 'Korean', native: '한국어', speech: 'ko-KR' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', native: '简体中文', speech: 'zh-CN' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', native: '繁體中文', speech: 'zh-TW' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', speech: 'ta-IN' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', speech: 'te-IN' },
  { code: 'mr', name: 'Marathi', native: 'मराठी', speech: 'mr-IN' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', speech: 'gu-IN' },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', speech: 'pa-IN' },
];

export function findLanguage(code: string): Language {
  return LANGUAGES.find((language) => language.code === code) ?? LANGUAGES[0];
}
