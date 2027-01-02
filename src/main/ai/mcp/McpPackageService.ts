import * as fs from 'node:fs'
import * as path from 'node:path'

import StreamZip from 'node-stream-zip'
import { v4 as uuidv4 } from 'uuid'

import { application } from '@application'
import { loggerService } from '@logger'
import {
  applyPlatformOverrides,
  type BaseMcpPackageManifest,
  type McpPackageManifest,
  type ResolvedMcpConfig
} from '@main/utils/mcpPackageManifest'
import { assertNoFoldedPathCollisions, assertZipEntriesWithin } from '@main/utils/zipSafety'

export {
  applyPlatformOverrides,
  buildResolvedEnv,
  performVariableSubstitution,
  validateArgs,
  validateCommand
} from '@main/utils/mcpPackageManifest'
export type { DxtManifest, McpbManifest, McpPackageManifest, ResolvedMcpConfig } from '@main/utils/mcpPackageManifest'

const logger = loggerService.withContext('McpPackageService')

/**
 * Ensure a target path is within the base directory to prevent path traversal attacks.
 *
 * @param basePath - The base directory that the target must be within
 * @param targetPath - The target path to validate
 * @returns The resolved target path if valid
 * @throws Error if the target path escapes the base directory
 */
export function ensurePathWithin(basePath: string, targetPath: string): string {
  const resolvedBase = path.resolve(basePath)
  const resolvedTarget = path.resolve(path.normalize(targetPath))

  // Must be direct child of base directory, no subdirectories allowed
  if (path.dirname(resolvedTarget) !== resolvedBase) {
    throw new Error('Path traversal detected: target path must be direct child of base directory')
  }

  return resolvedTarget
}

export interface McpPackageUploadResult {
  success: boolean
  data?: {
    manifest: McpPackageManifest
    extractDir: string
  }
  error?: string
}

export type McpPackageFormat = 'dxt' | 'mcpb'

const MCP_PACKAGE_UPLOAD_MAX_BYTES = 100 * 1024 * 1024

type ParsedMcpPackageManifest = BaseMcpPackageManifest & {
  dxt_version?: string
  manifest_version?: string
}

export function validatePackageUploadPayload(
  fileBuffer: ArrayBuffer | NodeJS.ArrayBufferView,
  fileName: string,
  packageFormat: McpPackageFormat
): Buffer {
  if (typeof fileName !== 'string') {
    throw new Error('Invalid MCP package upload: file name must be a string')
  }

  const trimmedFileName = fileName.trim()
  if (!trimmedFileName) {
    throw new Error('Invalid MCP package upload: file name cannot be empty')
  }
  if (trimmedFileName !== fileName) {
    throw new Error('Invalid MCP package upload: file name cannot contain leading or trailing whitespace')
  }
  if (trimmedFileName.includes('\0') || /[/\\]/.test(trimmedFileName)) {
    throw new Error('Invalid MCP package upload: file name cannot contain path separators')
  }
  if (!/^[A-Za-z0-9._ ()@+-]+$/.test(trimmedFileName)) {
    throw new Error('Invalid MCP package upload: file name contains unsupported characters')
  }
  if (path.extname(trimmedFileName).toLowerCase() !== `.${packageFormat}`) {
    throw new Error(`Invalid MCP package upload: expected a .${packageFormat} file`)
  }

  let buffer: Buffer
  if (fileBuffer instanceof ArrayBuffer) {
    buffer = Buffer.from(fileBuffer)
  } else if (ArrayBuffer.isView(fileBuffer)) {
    buffer = Buffer.from(fileBuffer.buffer, fileBuffer.byteOffset, fileBuffer.byteLength)
  } else {
    throw new Error('Invalid MCP package upload: file buffer must be an ArrayBuffer')
  }

  if (buffer.byteLength === 0) {
    throw new Error('Invalid MCP package upload: file buffer cannot be empty')
  }
  if (buffer.byteLength > MCP_PACKAGE_UPLOAD_MAX_BYTES) {
    throw new Error('Invalid MCP package upload: file exceeds the 100 MiB size limit')
  }

  return buffer
}

export class McpPackageService {
  private get tempDir(): string {
    return application.getPath('feature.dxt.uploads.temp')
  }
  private get mcpDir(): string {
    return application.getPath('feature.mcp')
  }

  private isWithinDir(baseDir: string, targetPath: string): boolean {
    const relative = path.relative(baseDir, targetPath)
    return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
  }

  private async moveDirectory(source: string, destination: string): Promise<void> {
    try {
      // Try rename first (works if on same filesystem)
      fs.renameSync(source, destination)
    } catch (error) {
      // If rename fails (cross-filesystem), use copy + remove
      logger.debug('Cross-filesystem move detected, using copy + remove')

      // Ensure parent directory exists
      const parentDir = path.dirname(destination)
      if (!fs.existsSync(parentDir)) {
        fs.mkdirSync(parentDir, { recursive: true })
      }

      // Recursively copy directory
      await this.copyDirectory(source, destination)

      // Remove source directory
      fs.rmSync(source, { recursive: true, force: true })
    }
  }

  private async copyDirectory(source: string, destination: string): Promise<void> {
    // Create destination directory
    fs.mkdirSync(destination, { recursive: true })

    // Read source directory
    const entries = fs.readdirSync(source, { withFileTypes: true })

    // Copy each entry
    for (const entry of entries) {
      const sourcePath = path.join(source, entry.name)
      const destPath = path.join(destination, entry.name)

      if (entry.isDirectory()) {
        await this.copyDirectory(sourcePath, destPath)
      } else {
        fs.copyFileSync(sourcePath, destPath)
      }
    }
  }

  private async replacePackageDirectory(source: string, destination: string, serverDirName: string): Promise<void> {
    const stagedDir = ensurePathWithin(this.mcpDir, path.join(this.mcpDir, `${serverDirName}.staged-${uuidv4()}`))
    const backupDir = ensurePathWithin(this.mcpDir, path.join(this.mcpDir, `${serverDirName}.backup-${uuidv4()}`))
    let hasBackup = false

    try {
      await this.moveDirectory(source, stagedDir)

      if (fs.existsSync(destination)) {
        logger.debug(`Moving existing server directory to backup: ${destination}`)
        fs.renameSync(destination, backupDir)
        hasBackup = true
      }

      fs.renameSync(stagedDir, destination)

      if (hasBackup) {
        try {
          fs.rmSync(backupDir, { recursive: true, force: true })
        } catch (error) {
          logger.warn(`Failed to remove old MCP package backup: ${backupDir}`, error as Error)
        }
      }
    } catch (error) {
      if (hasBackup && !fs.existsSync(destination) && fs.existsSync(backupDir)) {
        fs.renameSync(backupDir, destination)
      }
      if (fs.existsSync(stagedDir)) {
        try {
          fs.rmSync(stagedDir, { recursive: true, force: true })
        } catch (cleanupError) {
          logger.warn(`Failed to remove staged MCP package directory: ${stagedDir}`, cleanupError as Error)
        }
      }
      throw error
    }
  }

  /**
   * Stage an uploaded package buffer to a temp file and install it. The renderer sends the
   * file as an ArrayBuffer over IpcApi; this writes it under the service temp dir and hands
   * off to the shared extract/install path.
   */
  public async uploadDxt(fileBuffer: ArrayBuffer, fileName: string): Promise<McpPackageUploadResult> {
    return this.uploadFromBuffer(fileBuffer, fileName, 'dxt')
  }

  public async uploadMcpb(fileBuffer: ArrayBuffer, fileName: string): Promise<McpPackageUploadResult> {
    return this.uploadFromBuffer(fileBuffer, fileName, 'mcpb')
  }

  private async uploadFromBuffer(
    fileBuffer: ArrayBuffer,
    fileName: string,
    packageFormat: McpPackageFormat
  ): Promise<McpPackageUploadResult> {
    const packageLabel = packageFormat === 'mcpb' ? 'MCPB' : 'DXT'
    try {
      const fileData = validatePackageUploadPayload(fileBuffer, fileName, packageFormat)
      await fs.promises.mkdir(this.tempDir, { recursive: true })
      // `fileName` is renderer-supplied; basename it so a value like `../../evil` can't escape tempDir.
      const tempPath = path.join(this.tempDir, `temp_file_${uuidv4()}_${path.basename(fileName)}`)
      await fs.promises.writeFile(tempPath, fileData)
      return await this.uploadPackage(tempPath, packageFormat)
    } catch (error) {
      logger.error(`${packageLabel} upload error:`, error as Error)
      return {
        success: false,
        error: error instanceof Error ? error.message : `Failed to upload ${packageLabel} file`
      }
    }
  }

  private async uploadPackage(filePath: string, packageFormat: McpPackageFormat): Promise<McpPackageUploadResult> {
    const packageLabel = packageFormat === 'mcpb' ? 'MCPB' : 'DXT'
    const tempExtractDir = path.join(this.tempDir, `${packageFormat}_${uuidv4()}`)

    try {
      // Validate file exists
      if (!fs.existsSync(filePath)) {
        throw new Error(`${packageLabel} file not found`)
      }

      // Extract the package file (which is a ZIP archive) to a temporary directory
      logger.debug(`Extracting ${packageLabel} file: ${filePath}`)

      const zip = new StreamZip.async({ file: filePath })
      try {
        // Reject any zip-slip entry before writing anything to disk, and any entries that
        // collide once case and Unicode are folded (they land on one file on Windows and
        // default macOS volumes, so the extracted package would depend on entry order).
        const entryNames = Object.keys(await zip.entries())
        assertZipEntriesWithin(entryNames, tempExtractDir)
        assertNoFoldedPathCollisions(entryNames, `${packageLabel} package`)
        await zip.extract(null, tempExtractDir)
      } finally {
        await zip.close()
      }

      // Read and validate the manifest.json
      const manifestPath = path.join(tempExtractDir, 'manifest.json')
      if (!fs.existsSync(manifestPath)) {
        throw new Error(`manifest.json not found in ${packageLabel} file`)
      }

      const manifestContent = fs.readFileSync(manifestPath, 'utf-8')
      const parsedManifest: ParsedMcpPackageManifest = JSON.parse(manifestContent)

      // Validate required fields in manifest
      let manifest: McpPackageManifest
      if (packageFormat === 'mcpb') {
        if (!parsedManifest.manifest_version) {
          throw new Error('Invalid manifest: missing manifest_version')
        }
        manifest = { ...parsedManifest, manifest_version: parsedManifest.manifest_version }
      } else {
        if (!parsedManifest.dxt_version) {
          throw new Error('Invalid manifest: missing dxt_version')
        }
        manifest = { ...parsedManifest, dxt_version: parsedManifest.dxt_version }
      }
      if (!manifest.name) {
        throw new Error('Invalid manifest: missing name')
      }
      if (!manifest.version) {
        throw new Error('Invalid manifest: missing version')
      }
      if (!manifest.server) {
        throw new Error('Invalid manifest: missing server configuration')
      }
      if (!manifest.server.mcp_config) {
        throw new Error('Invalid manifest: missing server.mcp_config')
      }
      if (!manifest.server.mcp_config.command) {
        throw new Error('Invalid manifest: missing server.mcp_config.command')
      }
      if (!Array.isArray(manifest.server.mcp_config.args)) {
        throw new Error('Invalid manifest: server.mcp_config.args must be an array')
      }

      // Use server name as the final extract directory for automatic version management
      const serverDirName = `server-${manifest.name}`
      const finalExtractDir = ensurePathWithin(this.mcpDir, path.join(this.mcpDir, serverDirName))

      // Stage the new package first, then swap directories so a failed install
      // does not destroy the last working version.
      await this.replacePackageDirectory(tempExtractDir, finalExtractDir, serverDirName)
      logger.debug(`${packageLabel} server extracted to: ${finalExtractDir}`)

      // Clean up the uploaded package file if it's in temp directory
      if (filePath.startsWith(this.tempDir)) {
        fs.unlinkSync(filePath)
      }

      // Return success with manifest and extraction path
      return {
        success: true,
        data: {
          manifest,
          extractDir: finalExtractDir
        }
      }
    } catch (error) {
      // Clean up on error
      if (fs.existsSync(tempExtractDir)) {
        fs.rmSync(tempExtractDir, { recursive: true, force: true })
      }

      const errorMessage = error instanceof Error ? error.message : `Failed to process ${packageLabel} file`
      logger.error(`${packageLabel} upload error:`, error as Error)

      return {
        success: false,
        error: errorMessage
      }
    }
  }

  /**
   * Get resolved MCP configuration for a legacy package server with platform overrides and variable substitution
   */
  public getResolvedMcpConfig(dxtPath: string, userConfig?: Record<string, unknown>): ResolvedMcpConfig | null {
    try {
      const resolvedMcpDir = path.resolve(this.mcpDir)
      const resolvedDxtPath = path.resolve(dxtPath)
      const realMcpDir = fs.existsSync(resolvedMcpDir) ? fs.realpathSync(resolvedMcpDir) : null
      const lexicallyWithin =
        this.isWithinDir(resolvedMcpDir, resolvedDxtPath) ||
        (realMcpDir !== null && this.isWithinDir(realMcpDir, resolvedDxtPath))
      if (!lexicallyWithin) {
        logger.warn(`Blocked package resolution outside MCP directory: ${dxtPath}`)
        return null
      }

      const manifestPath = path.join(resolvedDxtPath, 'manifest.json')
      if (!fs.existsSync(manifestPath)) {
        logger.error(`Manifest not found: ${manifestPath}`)
        return null
      }

      const realDxtPath = fs.realpathSync(resolvedDxtPath)
      const realManifestPath = fs.realpathSync(manifestPath)
      if (
        !realMcpDir ||
        !this.isWithinDir(realMcpDir, realDxtPath) ||
        !this.isWithinDir(realDxtPath, realManifestPath)
      ) {
        logger.warn(`Blocked symlinked package resolution outside MCP directory: ${dxtPath}`)
        return null
      }

      const manifestContent = fs.readFileSync(realManifestPath, 'utf-8')
      const manifest: McpPackageManifest = JSON.parse(manifestContent)

      if (!manifest.server?.mcp_config) {
        logger.error('No mcp_config found in manifest')
        return null
      }

      const resolvedConfig = applyPlatformOverrides(manifest.server.mcp_config, realDxtPath, userConfig)

      logger.debug('Resolved MCP config:', {
        command: resolvedConfig.command,
        args: resolvedConfig.args,
        env: resolvedConfig.env ? Object.keys(resolvedConfig.env) : undefined
      })

      return resolvedConfig
    } catch (error) {
      logger.error('Failed to resolve MCP config:', error as Error)
      return null
    }
  }

  private resolveContainedMcpDir(targetPath: string): string | null {
    try {
      return ensurePathWithin(this.mcpDir, targetPath)
    } catch (error) {
      if (fs.existsSync(this.mcpDir) && fs.existsSync(targetPath)) {
        try {
          return ensurePathWithin(fs.realpathSync(this.mcpDir), fs.realpathSync(targetPath))
        } catch (realError) {
          logger.warn('Refusing to remove dxtPath outside MCP directory', {
            targetPath,
            error: realError instanceof Error ? realError.message : String(realError)
          })
          return null
        }
      }
      logger.warn('Refusing to remove dxtPath outside MCP directory', {
        targetPath,
        error: error instanceof Error ? error.message : String(error)
      })
      return null
    }
  }

  public normalizePackageDirKey(targetPath: string): string {
    let resolved = path.resolve(targetPath)
    if (fs.existsSync(resolved)) {
      try {
        resolved = fs.realpathSync(resolved)
      } catch {
        // Keep lexical path.resolve when realpath fails on transient entries.
      }
    }
    return process.platform === 'win32' || process.platform === 'darwin' ? resolved.toLowerCase() : resolved
  }

  /**
   * Resolve the contained directory within `feature.mcp` that `cleanupPackageServer`
   * would remove, returning `null` if `dxtPath` escapes or no directory exists.
   */
  public resolveCleanupDir(serverName: string, dxtPath?: string): string | null {
    try {
      const trimmedDxtPath = dxtPath?.trim()
      if (trimmedDxtPath) {
        const resolvedDxtDir = this.resolveContainedMcpDir(trimmedDxtPath)
        if (!resolvedDxtDir) {
          return null
        }
        if (fs.existsSync(resolvedDxtDir)) {
          return resolvedDxtDir
        }
      }

      const serverDir = ensurePathWithin(this.mcpDir, path.join(this.mcpDir, `server-${serverName}`))
      return fs.existsSync(serverDir) ? serverDir : null
    } catch {
      return null
    }
  }

  public cleanupPackageServer(serverName: string, dxtPath?: string): boolean {
    try {
      const targetDir = this.resolveCleanupDir(serverName, dxtPath)
      if (targetDir) {
        logger.debug(`Removing package server directory: ${targetDir}`)
        fs.rmSync(targetDir, { recursive: true, force: true })
        return true
      }

      logger.warn(`Server directory not found: ${dxtPath?.trim() || path.join(this.mcpDir, `server-${serverName}`)}`)
      return false
    } catch (error) {
      logger.error('Failed to cleanup package server:', error as Error)
      return false
    }
  }

  public cleanup() {
    try {
      if (fs.existsSync(this.tempDir)) {
        fs.rmSync(this.tempDir, { recursive: true, force: true })
      }
    } catch (error) {
      logger.error('Cleanup error:', error as Error)
    }
  }
}

export const mcpPackageService = new McpPackageService()

export default McpPackageService
