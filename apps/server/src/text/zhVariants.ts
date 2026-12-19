const VARIANTS: Record<string, string> = {
  妳: '你',
  她: '他',
}

export function foldZhVariants(text: string): string {
  let out = ''
  for (const ch of text) out += VARIANTS[ch] ?? ch
  return out
}
