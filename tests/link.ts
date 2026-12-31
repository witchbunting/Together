import { expect, type Page } from '@playwright/test'
export const click = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
export async function link(a: Page, b: Page) {
  await click(a, '创建邀请')
  const read = async (p: Page) => {
    const area = p.getByLabel('本端信息')
    await area.waitFor()
    return area.inputValue()
  }
  const invite = await read(a)
  await b.getByLabel('对方信息').fill(invite)
  await click(b, '生成应答')
  const answer = await read(b)
  await a.getByLabel('对方信息').fill(answer)
  await click(a, '应用应答')
  for (const p of [a, b]) await expect(p.getByTestId('phase')).toHaveText('已连接', { timeout: 15000 })
  return invite
}
