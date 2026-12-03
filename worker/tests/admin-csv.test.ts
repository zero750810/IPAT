import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCsv } from '../../frontend/src/utils/csv'

test('csv starts with BOM and neutralises spreadsheet formulas', () => {
  const csv = buildCsv(['姓名', '電話'], [['=HYPERLINK("x")', '+886912'], ['@a', '-1'], ['王, "小" 明', 5]])
  assert.equal(csv.charCodeAt(0), 0xfeff)
  assert.equal(
    csv.slice(1),
    '姓名,電話\r\n"\'=HYPERLINK(""x"")",\'+886912\r\n\'@a,\'-1\r\n"王, ""小"" 明",5\r\n',
  )
})
