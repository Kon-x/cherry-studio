import zh from '../../../src/renderer/i18n/locales/zh-cn.json'
import type { OutputFor } from '../../../src/shared/ipc/types'
import { expect, test } from './fixtures/electron.fixture'
import { openSettings } from './utils/navigation'

test('Local Models opens with GGUF, OCR and speech download controls', async ({ mainWindow: page }, testInfo) => {
  await page.evaluate(async () => {
    await window.api.preference.set('app.language', 'zh-CN')
  })
  await page.reload()
  const catalog = (await page.evaluate(() =>
    window.api.ipcApi.request('local_model.list')
  )) as OutputFor<'local_model.list'>
  const gguf = catalog.models.find(({ task, tunedFor }) => task === 'llm' && !tunedFor)
  expect(gguf, 'The real catalog must provide a portable GGUF model').toBeDefined()

  await openSettings(page)
  await page
    .locator('[data-ui~="settings.navigation"]')
    .getByRole('button', { name: zh['settings.dependencies.localModels.title'], exact: true })
    .click()

  const ggufCard = page.getByRole('listitem').filter({ has: page.getByText(gguf!.id, { exact: true }) })
  await expect(ggufCard).toBeVisible()
  await expect(
    ggufCard.getByRole('button', { name: zh['settings.dependencies.localModels.download'], exact: true })
  ).toBeEnabled()

  for (const modelName of [
    zh['settings.dependencies.localModels.ocr.name'],
    zh['settings.voice.model.funasr'],
    zh['settings.voice.model.kokoro_tts']
  ]) {
    const card = page.getByRole('listitem', { name: modelName, exact: true })
    await expect(card).toBeVisible()
    await expect(
      card.getByRole('button', { name: zh['settings.dependencies.localModels.download'], exact: true })
    ).toBeEnabled()
  }

  await page.setViewportSize({ width: 1083, height: 605 })
  const nativeScreenshot = testInfo.outputPath('native-local-models.png')
  await page.screenshot({ path: nativeScreenshot })
  await testInfo.attach('OCR and speech models retained', { path: nativeScreenshot, contentType: 'image/png' })
  await ggufCard.scrollIntoViewIfNeeded()
  const screenshot = testInfo.outputPath('local-model-catalog.png')
  await page.screenshot({ path: screenshot })
  await testInfo.attach('Local Models with GGUF, OCR and speech', { path: screenshot, contentType: 'image/png' })
})
