import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'crypto';
import { createReadStream, ReadStream } from 'fs';
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { In, Repository } from 'typeorm';
import {
  Attachment,
  AttachmentScope,
  AutomationAttachment,
  Execution,
  ExecutionAttachment,
  ExecutionAttachmentOrigin,
  ExecutionStatus,
} from '../database/entities';
import { SettingsService } from '../settings/settings.service';
import {
  decodeMultipartFilename,
  isOfficeExtractableExt,
  MAX_ATTACHMENTS_PER_EXECUTION,
  resolveAttachmentExtensionFromFilename,
  sanitizeAttachmentDiskFilename,
} from './attachment-formats.util';
import { extractOfficeText } from './attachment-parser.util';

export interface UploadedMultipartFile {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  destination?: string;
  filename?: string;
  path?: string;
  buffer?: Buffer;
}

export interface AttachmentDownloadSource {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  stream: ReadStream;
}

export interface PreparedRuntimeAttachment {
  id: string;
  filename: string;
  runtimeFilename: string;
  runtimePath: string;
  extractedTextPath: string | null;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  isBinary: boolean;
  origin: ExecutionAttachmentOrigin;
}

@Injectable()
export class AttachmentsService {
  private readonly logger = new Logger(AttachmentsService.name);
  private resolvedBaseDir: string | null = null;

  constructor(
    @InjectRepository(Attachment)
    private readonly attachmentsRepo: Repository<Attachment>,
    @InjectRepository(AutomationAttachment)
    private readonly automationAttachmentsRepo: Repository<AutomationAttachment>,
    @InjectRepository(ExecutionAttachment)
    private readonly executionAttachmentsRepo: Repository<ExecutionAttachment>,
    @InjectRepository(Execution)
    private readonly executionsRepo: Repository<Execution>,
    private readonly settingsService: SettingsService,
    private readonly configService: ConfigService,
  ) {}

  async ensureStorageDirs(): Promise<{ baseDir: string; filesDir: string; tmpDir: string }> {
    if (!this.resolvedBaseDir) {
      const explicitDir = this.configService.get<string>('ATTACHMENTS_BASE_DIR', '').trim();
      const artifactsBase = this.configService
        .get<string>('ARTIFACTS_BASE_DIR', '/data/artifacts')
        .trim();
      const preferred = explicitDir || path.join(artifactsBase, '_attachments');

      try {
        await mkdir(preferred, { recursive: true, mode: 0o700 });
        this.resolvedBaseDir = preferred;
      } catch {
        const fallback = path.join(os.tmpdir(), 'trigger-ops-attachments');
        await mkdir(fallback, { recursive: true, mode: 0o700 });
        this.resolvedBaseDir = fallback;
      }
    }

    const filesDir = path.join(this.resolvedBaseDir, 'files');
    const tmpDir = path.join(this.resolvedBaseDir, '_tmp');
    await mkdir(filesDir, { recursive: true, mode: 0o700 });
    await mkdir(tmpDir, { recursive: true, mode: 0o700 });

    return {
      baseDir: this.resolvedBaseDir,
      filesDir,
      tmpDir,
    };
  }

  private async computeSha256FromFile(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = createHash('sha256');
      const stream = createReadStream(filePath);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('error', reject);
      stream.on('end', () => resolve(hash.digest('hex')));
    });
  }

  private async fileExistsOnDisk(storagePath: string | null): Promise<boolean> {
    if (!storagePath) return false;
    try {
      const st = await lstat(storagePath);
      return st.isFile();
    } catch {
      return false;
    }
  }

  async serializeAttachment(
    attachment: Attachment,
    extra?: { origin?: ExecutionAttachmentOrigin },
  ) {
    const existsOnDisk = await this.fileExistsOnDisk(attachment.storagePath);
    return {
      id: attachment.id,
      filename: attachment.filename,
      extension: attachment.extension,
      mimeType: attachment.mimeType,
      isBinary: Boolean(attachment.isBinary),
      sizeBytes: attachment.sizeBytes,
      sha256: attachment.sha256,
      scope: attachment.scope,
      ...(extra?.origin ? { origin: extra.origin } : {}),
      storedInContainer: existsOnDisk,
      ephemeralPurged: Boolean(attachment.ephemeralPurgedAt || !existsOnDisk),
      ephemeralPurgedAt: attachment.ephemeralPurgedAt,
      uploadedBy: attachment.uploadedBy,
      createdAt: attachment.createdAt,
    };
  }

  async uploadFile(
    file: UploadedMultipartFile | undefined,
    options?: { scope?: AttachmentScope; uploadedBy?: string | null },
  ) {
    const cleanupTemp = async () => {
      if (file?.path) {
        await rm(file.path, { force: true }).catch(() => undefined);
      }
    };

    if (!file) {
      throw new BadRequestException('Nenhum arquivo foi enviado no campo "file".');
    }

    const originalFilename = decodeMultipartFilename(file.originalname);
    const sizeBytes = file.size ?? file.buffer?.byteLength ?? 0;

    if (sizeBytes <= 0) {
      await cleanupTemp();
      throw new BadRequestException(`O arquivo "${originalFilename}" está vazio (0 bytes).`);
    }

    const cfg = await this.settingsService.getAttachmentsConfig();
    const maxBytes = cfg.maxFileSizeMb * 1024 * 1024;
    if (sizeBytes > maxBytes) {
      await cleanupTemp();
      throw new BadRequestException(
        `O arquivo "${originalFilename}" excede o tamanho máximo permitido de ${cfg.maxFileSizeMb} MB.`,
      );
    }

    const enabledRules = cfg.extensions.filter((r) => r.enabled);
    const matchedRule = resolveAttachmentExtensionFromFilename(originalFilename, enabledRules);
    if (!matchedRule) {
      await cleanupTemp();
      const ext = path.extname(originalFilename).toLowerCase() || '(sem extensão)';
      throw new BadRequestException(
        `A extensão "${ext}" do arquivo "${originalFilename}" não está habilitada em Configurações → Anexos.`,
      );
    }

    const { filesDir } = await this.ensureStorageDirs();
    const fileUuid = randomUUID();
    const safeDiskName = `${fileUuid}-${sanitizeAttachmentDiskFilename(originalFilename)}`;
    const targetStoragePath = path.join(filesDir, safeDiskName);

    let sha256: string;
    try {
      if (file.path) {
        try {
          await rename(file.path, targetStoragePath);
        } catch {
          await copyFile(file.path, targetStoragePath);
          await rm(file.path, { force: true }).catch(() => undefined);
        }
        await chmod(targetStoragePath, 0o600);
        sha256 = await this.computeSha256FromFile(targetStoragePath);
      } else if (file.buffer) {
        sha256 = createHash('sha256').update(file.buffer).digest('hex');
        await writeFile(targetStoragePath, file.buffer, { mode: 0o600 });
        await chmod(targetStoragePath, 0o600);
      } else {
        throw new BadRequestException('Conteúdo do arquivo não recebido.');
      }
    } catch (err) {
      await cleanupTemp();
      await rm(targetStoragePath, { force: true }).catch(() => undefined);
      throw err;
    }

    const entity = this.attachmentsRepo.create({
      filename: originalFilename,
      storagePath: targetStoragePath,
      mimeType: matchedRule.mimeType || file.mimetype || 'application/octet-stream',
      extension: matchedRule.ext,
      sizeBytes,
      sha256,
      isBinary: matchedRule.isBinary,
      scope: options?.scope ?? AttachmentScope.EXECUTION,
      ephemeralPurgedAt: null,
      uploadedBy: options?.uploadedBy ?? null,
    });

    const saved = await this.attachmentsRepo.save(entity);
    return this.serializeAttachment(saved);
  }

  async findByIdsOrFail(ids: string[]): Promise<Attachment[]> {
    const uniqueIds = Array.from(new Set((ids ?? []).filter(Boolean)));
    if (uniqueIds.length === 0) return [];
    if (uniqueIds.length > MAX_ATTACHMENTS_PER_EXECUTION) {
      throw new BadRequestException(
        `Limite máximo de ${MAX_ATTACHMENTS_PER_EXECUTION} anexos por operação excedido.`,
      );
    }

    const found = await this.attachmentsRepo.find({
      where: { id: In(uniqueIds) },
    });

    if (found.length !== uniqueIds.length) {
      const foundSet = new Set(found.map((a) => a.id));
      const missing = uniqueIds.filter((id) => !foundSet.has(id));
      throw new BadRequestException(
        `Um ou mais anexos informados não foram encontrados (${missing[0]}).`,
      );
    }

    // Verifica se todos os arquivos ainda estão disponíveis em disco
    for (const att of found) {
      const exists = await this.fileExistsOnDisk(att.storagePath);
      if (!exists) {
        throw new BadRequestException(
          `O arquivo físico do anexo "${att.filename}" não está mais disponível no container. Faça o upload novamente.`,
        );
      }
    }

    const byId = new Map(found.map((a) => [a.id, a]));
    return uniqueIds.map((id) => byId.get(id)!);
  }

  async syncAutomationAttachments(automationId: string, attachmentIds?: string[]) {
    const uniqueIds = Array.from(new Set((attachmentIds ?? []).filter(Boolean)));
    if (uniqueIds.length > MAX_ATTACHMENTS_PER_EXECUTION) {
      throw new BadRequestException(
        `Cada automação pode ter no máximo ${MAX_ATTACHMENTS_PER_EXECUTION} anexos fixos.`,
      );
    }

    if (uniqueIds.length > 0) {
      await this.findByIdsOrFail(uniqueIds);
      await this.attachmentsRepo.update(
        { id: In(uniqueIds) },
        { scope: AttachmentScope.AUTOMATION },
      );
    }

    await this.automationAttachmentsRepo.delete({ automationId });

    if (uniqueIds.length > 0) {
      await this.automationAttachmentsRepo.save(
        uniqueIds.map((attachmentId) =>
          this.automationAttachmentsRepo.create({
            automationId,
            attachmentId,
          }),
        ),
      );
    }
  }

  async bindExecutionAttachments(
    executionId: string,
    items: Array<{ attachmentId: string; origin: ExecutionAttachmentOrigin }>,
  ): Promise<void> {
    if (!items || items.length === 0) return;

    const byAttachment = new Map<string, ExecutionAttachmentOrigin>();
    for (const item of items) {
      if (!item.attachmentId) continue;
      const existing = byAttachment.get(item.attachmentId);
      if (!existing || item.origin === ExecutionAttachmentOrigin.AUTOMATION) {
        byAttachment.set(item.attachmentId, item.origin);
      }
    }

    if (byAttachment.size === 0) return;
    if (byAttachment.size > MAX_ATTACHMENTS_PER_EXECUTION * 2) {
      throw new BadRequestException(
        `Limite máximo de anexos por execução excedido.`,
      );
    }

    const values = Array.from(byAttachment.entries()).map(([attachmentId, origin]) => ({
      executionId,
      attachmentId,
      origin,
    }));

    await this.executionAttachmentsRepo
      .createQueryBuilder()
      .insert()
      .into(ExecutionAttachment)
      .values(values)
      .orIgnore()
      .execute();
  }

  async listByExecution(executionId: string) {
    const bindings = await this.executionAttachmentsRepo.find({
      where: { executionId },
      relations: ['attachment'],
      order: { createdAt: 'ASC' },
    });

    const valid = bindings.filter((b) => Boolean(b.attachment));
    valid.sort((a, b) => {
      if (a.origin !== b.origin) {
        return a.origin === ExecutionAttachmentOrigin.AUTOMATION ? -1 : 1;
      }
      return a.attachment.filename.localeCompare(b.attachment.filename);
    });

    return Promise.all(
      valid.map((b) => this.serializeAttachment(b.attachment, { origin: b.origin })),
    );
  }

  async resolveDownloadById(id: string): Promise<AttachmentDownloadSource> {
    const attachment = await this.attachmentsRepo.findOne({ where: { id } });
    if (!attachment) {
      throw new NotFoundException('Anexo não encontrado.');
    }

    if (!attachment.storagePath || !(await this.fileExistsOnDisk(attachment.storagePath))) {
      if (attachment.ephemeralPurgedAt) {
        throw new NotFoundException(
          'O arquivo físico deste anexo foi removido após o término da execução conforme a configuração de economia de espaço.',
        );
      }
      throw new NotFoundException('O arquivo físico deste anexo não está mais disponível no container.');
    }

    const st = await lstat(attachment.storagePath);
    return {
      filename: path.basename(attachment.filename) || 'anexo',
      mimeType: attachment.mimeType || 'application/octet-stream',
      sizeBytes: st.size,
      stream: createReadStream(attachment.storagePath),
    };
  }

  async remove(id: string) {
    const attachment = await this.attachmentsRepo.findOne({ where: { id } });
    if (!attachment) {
      throw new NotFoundException('Anexo não encontrado.');
    }

    if (attachment.storagePath) {
      await rm(attachment.storagePath, { force: true }).catch(() => undefined);
    }

    await this.automationAttachmentsRepo.delete({ attachmentId: attachment.id });
    attachment.storagePath = null;
    await this.attachmentsRepo.save(attachment);
    await this.attachmentsRepo.softDelete(attachment.id);
    return { deleted: true, id: attachment.id };
  }

  async prepareRuntimeForExecution(params: {
    executionId: string;
    runDir: string;
    automationAttachments?: Attachment[];
    onLogLine?: (line: string) => void;
  }): Promise<{
    attachments: PreparedRuntimeAttachment[];
    env: Record<string, string>;
  }> {
    const { executionId, runDir, automationAttachments = [], onLogLine } = params;

    if (automationAttachments.length > 0) {
      await this.bindExecutionAttachments(
        executionId,
        automationAttachments.map((att) => ({
          attachmentId: att.id,
          origin: ExecutionAttachmentOrigin.AUTOMATION,
        })),
      );
    }

    const bindings = await this.executionAttachmentsRepo.find({
      where: { executionId },
      relations: ['attachment'],
      order: { createdAt: 'ASC' },
    });

    const validBindings = bindings.filter((b) => Boolean(b.attachment));
    if (validBindings.length === 0) {
      return { attachments: [], env: {} };
    }

    validBindings.sort((a, b) => {
      if (a.origin !== b.origin) {
        return a.origin === ExecutionAttachmentOrigin.AUTOMATION ? -1 : 1;
      }
      return a.attachment.filename.localeCompare(b.attachment.filename);
    });

    const attachmentsDir = path.join(runDir, 'attachments');
    const extractedDir = path.join(attachmentsDir, '.extracted');
    await mkdir(attachmentsDir, { recursive: true, mode: 0o700 });

    const usedNames = new Set<string>();
    const prepared: PreparedRuntimeAttachment[] = [];

    for (const binding of validBindings) {
      const att = binding.attachment;
      if (!att.storagePath || !(await this.fileExistsOnDisk(att.storagePath))) {
        onLogLine?.(
          `[trigger-ops] Aviso: anexo "${att.filename}" não foi encontrado no armazenamento do container e será ignorado.`,
        );
        continue;
      }

      const rawBase = path.basename(att.filename) || 'anexo';
      const ext = path.extname(rawBase);
      const stem = ext ? rawBase.slice(0, -ext.length) : rawBase;
      const safeStem = stem.replace(/[\\/\0]+/g, '_').trim() || 'anexo';

      let runtimeFilename = `${safeStem}${ext}`;
      let counter = 2;
      while (usedNames.has(runtimeFilename.toLowerCase())) {
        runtimeFilename = `${safeStem}-${counter}${ext}`;
        counter += 1;
      }
      usedNames.add(runtimeFilename.toLowerCase());

      const runtimePath = path.join(attachmentsDir, runtimeFilename);
      await copyFile(att.storagePath, runtimePath);
      await chmod(runtimePath, 0o600);

      let extractedTextPath: string | null = null;
      if (isOfficeExtractableExt(att.extension)) {
        const format = att.extension.toLowerCase() === '.xlsx' ? 'xlsx' : 'docx';
        const extracted = await extractOfficeText(runtimePath, format);
        if (extracted.ok && extracted.text) {
          await mkdir(extractedDir, { recursive: true, mode: 0o700 });
          const candidatePath = path.join(extractedDir, `${runtimeFilename}.md`);
          await writeFile(candidatePath, extracted.text, { mode: 0o600 });
          extractedTextPath = candidatePath;
        }
      }

      prepared.push({
        id: att.id,
        filename: att.filename,
        runtimeFilename,
        runtimePath,
        extractedTextPath,
        mimeType: att.mimeType,
        extension: att.extension,
        sizeBytes: att.sizeBytes,
        isBinary: Boolean(att.isBinary),
        origin: binding.origin,
      });
    }

    if (prepared.length === 0) {
      return { attachments: [], env: {} };
    }

    const manifestPath = path.join(runDir, 'attachments-manifest.json');
    await writeFile(
      manifestPath,
      JSON.stringify(
        prepared.map((item) => ({
          id: item.id,
          filename: item.filename,
          path: item.runtimePath,
          extractedTextPath: item.extractedTextPath,
          mimeType: item.mimeType,
          extension: item.extension,
          sizeBytes: item.sizeBytes,
          isBinary: item.isBinary,
          origin: item.origin,
        })),
        null,
        2,
      ),
      { mode: 0o600 },
    );

    return {
      attachments: prepared,
      env: {
        TRG_ATTACHMENTS_DIR: attachmentsDir,
        TRG_ATTACHMENTS_JSON: manifestPath,
      },
    };
  }

  async purgeEphemeralForExecution(
    executionId: string,
    onLogLine?: (line: string) => void,
  ): Promise<void> {
    const cfg = await this.settingsService.getAttachmentsConfig();
    if (cfg.persistExecutionAttachments) {
      return;
    }

    const adhocBindings = await this.executionAttachmentsRepo.find({
      where: {
        executionId,
        origin: ExecutionAttachmentOrigin.ADHOC,
      },
      relations: ['attachment'],
    });

    if (adhocBindings.length === 0) return;

    let purgedCount = 0;
    for (const binding of adhocBindings) {
      const att = binding.attachment;
      if (!att || !att.storagePath) continue;

      // Nunca apaga anexos vinculados permanentemente a alguma Automação
      const linkedToAutomation = await this.automationAttachmentsRepo.count({
        where: { attachmentId: att.id },
      });
      if (linkedToAutomation > 0) continue;

      // Garante que nenhuma outra execução ativa/na fila esteja utilizando o mesmo anexo
      const activeExecCount = await this.executionAttachmentsRepo
        .createQueryBuilder('ea')
        .innerJoin('ea.execution', 'exec')
        .where('ea.attachmentId = :attachmentId', { attachmentId: att.id })
        .andWhere('ea.executionId != :executionId', { executionId })
        .andWhere('exec.status IN (:...activeStatuses)', {
          activeStatuses: [ExecutionStatus.QUEUED, ExecutionStatus.RUNNING],
        })
        .getCount();

      if (activeExecCount > 0) continue;

      await rm(att.storagePath, { force: true }).catch(() => undefined);
      att.storagePath = null;
      att.ephemeralPurgedAt = new Date();
      await this.attachmentsRepo.save(att);
      purgedCount += 1;
    }

    if (purgedCount > 0) {
      const msg = `[trigger-ops] Modo efêmero de anexos ativo: ${purgedCount} anexo(s) avulso(s) removido(s) do armazenamento após o término da execução.`;
      onLogLine?.(msg);
      this.logger.log(`${msg} (execução ${executionId})`);
    }
  }

  async readAttachmentBytes(filePath: string): Promise<Buffer> {
    return readFile(filePath);
  }
}
