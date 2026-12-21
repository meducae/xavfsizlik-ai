/**
 * Minimal namespaced i18n. Primary language: Uzbek Latin (`uz`).
 * Each feature owns its own dictionary and registers it with `defineMessages`:
 *
 *   // features/cameras/i18n.ts
 *   export const t = defineMessages('cameras', { uz: {...}, ru: {...}, en: {...} })
 *   // in a component
 *   const t = useT('cameras'); t('title'); t('count', { n: 4 })
 *
 * Missing keys fall back to uz, then to the key itself. `{name}` placeholders
 * are interpolated. Use the apostrophe ‘ (U+2018) in Uzbek: O‘zbekiston.
 */
import { useAppStore, type Locale } from '@/store/app'

type Dict = Record<string, string>
type Messages = { uz: Dict; ru?: Dict; en?: Dict }

const registry = new Map<string, Messages>()

export function defineMessages<M extends Messages>(ns: string, messages: M) {
  registry.set(ns, messages)
  return (key: keyof M['uz'] & string, params?: Record<string, string | number>) =>
    translate(useAppStore.getState().locale, ns, key, params)
}

export function translate(locale: Locale, ns: string, key: string, params?: Record<string, string | number>) {
  const m = registry.get(ns)
  let s = m?.[locale]?.[key] ?? m?.uz[key]
  if (s === undefined) {
    // allow 'ns.key' lookups across namespaces
    const dot = key.indexOf('.')
    if (dot > 0) {
      const other = registry.get(key.slice(0, dot))
      s = other?.[locale]?.[key.slice(dot + 1)] ?? other?.uz[key.slice(dot + 1)]
    }
  }
  if (s === undefined) return key
  if (!params) return s
  return s.replace(/\{(\w+)\}/g, (_, p) => (params[p] !== undefined ? String(params[p]) : `{${p}}`))
}

/** Hook: re-renders when the locale changes. */
export function useT(ns: string) {
  const locale = useAppStore((s) => s.locale)
  return (key: string, params?: Record<string, string | number>) => translate(locale, ns, key, params)
}

export const LOCALES: { id: Locale; label: string; short: string }[] = [
  { id: 'uz', label: 'O‘zbekcha', short: 'UZ' },
  { id: 'ru', label: 'Русский', short: 'RU' },
  { id: 'en', label: 'English', short: 'EN' },
]

/** Number formatting with locale-appropriate separators and tabular digits. */
export function fmtNum(n: number, digits = 0) {
  const locale = useAppStore.getState().locale
  const tag = locale === 'uz' ? 'uz-Latn-UZ' : locale === 'ru' ? 'ru-RU' : 'en-GB'
  return n.toLocaleString(tag, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}
