// 報名聯絡資料的格式檢查（ZER-1688）。公開報名與後台改聯絡資料共用同一份。
export const MAX_NAME_LENGTH = 50
export const EMAIL_PATTERN = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/
export const PHONE_PATTERN = /^[0-9+()#\s-]{6,30}$/

export const NAME_TOO_LONG = `姓名最多 ${MAX_NAME_LENGTH} 字`
export const EMAIL_INVALID = 'Email 格式不正確，請檢查後再送出'
export const PHONE_INVALID = '電話格式不正確，只能填數字、+、-、括號與空白'
