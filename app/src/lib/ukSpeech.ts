// Ukrainian text the way the Piper voice can read it. It reads letters only, so numbers and units are written out here. Pure.
const ONES = ['нуль', 'один', 'два', 'три', 'чотири', 'п’ять', 'шість', 'сім', 'вісім', 'дев’ять', 'десять', 'одинадцять', 'дванадцять', 'тринадцять', 'чотирнадцять', 'п’ятнадцять', 'шістнадцять', 'сімнадцять', 'вісімнадцять', 'дев’ятнадцять']
const TENS = ['', '', 'двадцять', 'тридцять', 'сорок', 'п’ятдесят', 'шістдесят', 'сімдесят', 'вісімдесят', 'дев’яносто']
const HUNDREDS = ['', 'сто', 'двісті', 'триста', 'чотириста', 'п’ятсот', 'шістсот', 'сімсот', 'вісімсот', 'дев’ятсот']
/** one / few / many: 1 метр, 2 метри, 5 метрів */
const form = (n: number, f: string[]) => (n % 10 === 1 && n % 100 !== 11 ? f[0] : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? f[1] : f[2])

export function words(n: number, feminine = false): string {
  if (n >= 1_000_000) return String(n).split('').map((d) => ONES[+d]).join(' ')
  if (n >= 1000) { const t = Math.floor(n / 1000), rest = n % 1000; return [t === 1 ? '' : words(t, true), form(t, ['тисяча', 'тисячі', 'тисяч']), rest ? words(rest, feminine) : ''].filter(Boolean).join(' ') }
  if (n >= 100) return [HUNDREDS[Math.floor(n / 100)], n % 100 ? words(n % 100, feminine) : ''].filter(Boolean).join(' ')
  if (n >= 20) return [TENS[Math.floor(n / 10)], n % 10 ? words(n % 10, feminine) : ''].filter(Boolean).join(' ')
  return feminine && n === 1 ? 'одна' : feminine && n === 2 ? 'дві' : ONES[n]
}

/** [forms after a whole number, form after a fraction, feminine] */
const UNITS: Record<string, [string[], string, boolean?]> = {
  'м²': [['квадратний метр', 'квадратні метри', 'квадратних метрів'], 'квадратного метра'],
  'м': [['метр', 'метри', 'метрів'], 'метра'],
  'см': [['сантиметр', 'сантиметри', 'сантиметрів'], 'сантиметра'],
  '%': [['відсоток', 'відсотки', 'відсотків'], 'відсотка'],
  '°': [['градус', 'градуси', 'градусів'], 'градуса'],
}

export function speakable(text: string): string {
  return text
    .replace(/#[0-9a-f]{6}/gi, '')
    .replace(/[*_`#✓⚠]/g, ' ')
    .replace(/(?:кв\.\s*м|м2)(?![а-яіїєґ0-9])/gi, 'м²')
    .replace(/(\d)\s*[×x]\s*(?=\d)/g, '$1 на ')
    .replace(/(\d+)(?:[.,](\d+))?(?:\s*(м²|см|м|%|°)(?![а-яіїєґa-z]))?/gi, (_, whole: string, part: string | undefined, unit: string | undefined) => {
      const n = Number(whole), u = unit ? UNITS[unit.toLowerCase()] : undefined
      const frac = part?.replace(/0+$/, '')
      if (frac) return `${words(n)} кома ${/^0/.test(frac) || frac.length > 3 ? frac.split('').map((d) => ONES[+d]).join(' ') : words(Number(frac))}${u ? ' ' + u[1] : ''}`
      return u ? `${words(n, u[2])} ${form(n, u[0])}` : words(n)
    })
    .replace(/\s+/g, ' ')
    .trim()
}
