const { Arch } = require('electron-builder')
const fs = require('fs')
const path = require('path')

const {
  readProjectBuildMetadata,
  replacePackagedBetterSqlite3,
  verifyPackagedExternalApp
} = require('../linux-native/compat')

exports.default = async function (
  context,
  { readMetadata = readProjectBuildMetadata, replaceBetterSqlite3 = replacePackagedBetterSqlite3 } = {}
) {
  const platform = context.packager.platform.name
  if (platform === 'windows') {
    fs.rmSync(path.join(context.appOutDir, 'LICENSE.electron.txt'), { force: true })
    fs.rmSync(path.join(context.appOutDir, 'LICENSES.chromium.html'), { force: true })
  } else if (platform === 'linux') {
    const arch = context.arch === Arch.arm64 ? 'arm64' : context.arch === Arch.x64 ? 'x64' : null
    if (!arch) throw new Error(`Unsupported Linux packaging architecture: ${context.arch}`)

    const projectRoot = path.join(__dirname, '../..')
    const { destination, manifest } = replaceBetterSqlite3({
      projectRoot,
      appOutDir: context.appOutDir,
      arch,
      metadata: readMetadata(projectRoot)
    })
    const { addonPath, inspection } = verifyPackagedExternalApp({ appOutDir: context.appOutDir, arch })
    process.stdout.write(
      `Installed GLIBC-compatible better-sqlite3 for linux-${arch} at ${destination} ` +
        `(ABI ${manifest.electronAbi}, ${JSON.stringify(manifest.requirements)})\n`
    )
    process.stdout.write(
      `Verified GLIBC-compatible external-app.node for linux-${arch} at ${addonPath} ` +
        `(${JSON.stringify(inspection.requirements)})\n`
    )
  }
}
