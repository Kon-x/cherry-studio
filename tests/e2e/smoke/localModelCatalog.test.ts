import zh from '../../../src/renderer/i18n/locales/zh-cn.json'
import type { OutputFor } from '../../../src/shared/ipc/types'
import { expect, test } from './fixtures/electron.fixture'
import { ipcRequest } from './utils/ipc'
import { openSettings } from './utils/navigation'

test('Local Models opens with GGUF, OCR and speech download controls', async ({ mainWindow: page }, testInfo) => {
  await page.evaluate(async () => {
    await window.api.preference.set('app.language', 'zh-CN')
  })
  await page.reload()
  const catalog = await ipcRequest<OutputFor<'local_model.list'>>(page, 'local_model.list')
  let gguf: (typeof catalog.models)[number] | undefined
  for (const model of catalog.models.filter(({ task, tunedFor }) => task === 'llm' && !tunedFor)) {
    const status = await ipcRequest<OutputFor<'local_model.get_status'>>(page, 'local_model.get_status', {
      id: model.id
    })
    if (status.status === 'not_downloaded') {
      gguf = model
      break
    }
  }
  await testInfo.attach('Model catalog tasks', {
    body: JSON.stringify({ models: catalog.models.map(({ id, task }) => ({ id, task })), selected: gguf?.id }),
    contentType: 'application/json'
  })
  expect(gguf, 'The real catalog must provide a supported, not-yet-downloaded GGUF model').toBeDefined()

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
