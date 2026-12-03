// 後台輸入檢查（ZER-1699）

// 標題／姓名：必須是字串，去頭尾空白後不能空。回去空白後的值，不合格回 null
export function cleanRequiredText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed || null
}

// 沒給（undefined）算通過；有給就必須是 0 以上的整數
export function isOptionalNonNegativeInt(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
}

export const NUMBER_ERROR = '費用與名額必須是 0 以上的整數'
