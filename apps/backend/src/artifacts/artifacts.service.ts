import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes, randomUUID } from 'crypto';
import { createReadStream, ReadStream } from 'fs';
import { chmod, copyFile, lstat, mkdir, open, readdir, readFile, rm, writeFile } from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { StringDecoder } from 'string_decoder';
import { Repository } from 'typeorm';
import {
  buildPaginatedResult,
  normalizePagination,
} from '../common/pagination.util';
import { Execution, ExecutionArtifact, TriggerType } from '../database/entities';
import {
  ArtifactExtensionRule,
  DEFAULT_ARTIFACT_EXTENSIONS,
  DEFAULT_MAX_ARTIFACT_SIZE_MB,
  normalizeExtension,
  resolveArtifactExtensionFromFilename,
} from './artifact-formats.util';
import { CreateManualArtifactDto } from './dto/artifact.dto';

const MAX_ARTIFACT_FILES = 30;
const MAX_INLINE_PREVIEW_BYTES = 256 * 1024; // 256 KB no payload JSON para preview rápido

function generatePublicToken(): string {
  return randomBytes(24).toString('base64url');
}

function titleFromFilename(filename: string): string {
  const base = path.basename(filename, path.extname(filename));
  const cleaned = base.replace(/[-_]+/g, ' ').trim();
  if (!cleaned) return 'Artefato';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function parseMarkdownMetadata(raw: string, filename: string): {
  title: string;
  summary: string | null;
  body: string;
} {
  let content = raw.replace(/\r\n/g, '\n');
  let title: string | null = null;
  let summary: string | null = null;

  // Frontmatter YAML simples opcional no topo do documento
  if (content.startsWith('---\n')) {
    const endIdx = content.indexOf('\n---\n', 4);
    if (endIdx !== -1 && endIdx < 2000) {
      const fmBlock = content.slice(4, endIdx);
      for (const line of fmBlock.split('\n')) {
        const match = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.+)$/);
        if (!match) continue;
        const key = match[1].trim().toLowerCase();
        const val = match[2].trim().replace(/^["']|["']$/g, '');
        if (key === 'title' && val) title = val;
        if (key === 'summary' && val) summary = val;
      }
      content = content.slice(endIdx + 5).replace(/^\n+/, '');
    }
  }

  // Fallback de título: primeiro heading # H1
  if (!title) {
    const h1Match = content.match(/^#\s+(.+)$/m);
    if (h1Match && h1Match[1].trim()) {
      title = h1Match[1].trim();
    }
  }

  if (!title) {
    title = titleFromFilename(filename);
  }

  return {
    title: title.slice(0, 240),
    summary: summary ? summary.slice(0, 500) : null,
    body: content,
  };
}

function detectCsvDelimiter(headerLine: string): string {
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;
  let tabs = 0;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas += 1;
      else if (ch === ';') semicolons += 1;
      else if (ch === '\t') tabs += 1;
    }
  }
  if (tabs > commas && tabs >= semicolons) return '\t';
  if (semicolons > commas) return ';';
  return ',';
}

function splitCsvRowSimple(line: string, delimiter: string): string[] {
  const cols: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cols.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cols.push(current.trim());
  return cols;
}

function summarizeTabularContent(content: string, forcedDelimiter?: string): string {
  const nonEmptyLines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (nonEmptyLines.length === 0) return 'Tabela vazia';

  const headerLine = nonEmptyLines[0];
  const delimiter = forcedDelimiter || detectCsvDelimiter(headerLine);
  const headers = splitCsvRowSimple(headerLine, delimiter).filter(Boolean);
  const dataRowCount = Math.max(0, nonEmptyLines.length - 1);
  const previewCols = headers.slice(0, 6).join(', ');
  const moreCols = headers.length > 6 ? ` (+${headers.length - 6})` : '';

  if (headers.length > 0) {
    return `${dataRowCount} registro(s) · Colunas: ${previewCols}${moreCols}`.slice(0, 500);
  }
  return `${nonEmptyLines.length} linha(s)`.slice(0, 500);
}

function summarizeJsonContent(content: string, ext: string): string {
  if (ext === '.jsonl') {
    const count = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean).length;
    return `${count} registro(s) JSON Lines`;
  }
  try {
    const parsed = JSON.parse(content) as unknown;
    if (Array.isArray(parsed)) {
      return `Array JSON com ${parsed.length} item(ns)`;
    }
    if (parsed && typeof parsed === 'object') {
      const keys = Object.keys(parsed as Record<string, unknown>);
      const sample = keys.slice(0, 5).join(', ');
      return `Objeto JSON (${keys.length} chave(s)${sample ? `: ${sample}` : ''})`.slice(0, 500);
    }
  } catch {
    // mantém resumo genérico se JSON for parcial ou muito grande
  }
  const lines = content.split(/\r?\n/).length;
  return `Documento JSON (${lines} linha(s))`;
}

export interface ArtifactDownloadSource {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  stream?: ReadStream;
  buffer?: Buffer;
}

@Injectable()
export class ArtifactsService {
  private readonly logger = new Logger(ArtifactsService.name);
  private resolvedBaseDir: string | null = null;

  constructor(
    @InjectRepository(ExecutionArtifact)
    private readonly artifactsRepo: Repository<ExecutionArtifact>,
    @InjectRepository(Execution)
    private readonly executionsRepo: Repository<Execution>,
    private readonly configService: ConfigService,
  ) {}

  private getAppUrl(): string {
    return this.configService.get<string>('APP_URL', 'http://localhost:8080').replace(/\/$/, '');
  }

  private async ensureExecutionStorageDir(executionId: string): Promise<string> {
    if (!this.resolvedBaseDir) {
      const configured = this.configService
        .get<string>('ARTIFACTS_BASE_DIR', '/data/artifacts')
        .trim();
      try {
        await mkdir(configured, { recursive: true, mode: 0o700 });
        this.resolvedBaseDir = configured;
      } catch {
        const fallback = path.join(os.tmpdir(), 'trigger-ops-artifacts');
        await mkdir(fallback, { recursive: true, mode: 0o700 });
        this.resolvedBaseDir = fallback;
      }
    }
    const execDir = path.join(this.resolvedBaseDir, executionId);
    await mkdir(execDir, { recursive: true, mode: 0o700 });
    return execDir;
  }

  buildPublicArtifactUrl(publicToken: string): string {
    return `${this.getAppUrl()}/p/artifacts/${publicToken}`;
  }

  buildPublicArtifactDownloadUrl(publicToken: string): string {
    return `${this.getAppUrl()}/api/public/artifacts/${publicToken}/download`;
  }

  buildPublicExecutionArtifactsUrl(publicArtifactsToken: string): string {
    return `${this.getAppUrl()}/p/executions/${publicArtifactsToken}/artifacts`;
  }

  private resolveOriginName(
    automation: { name?: string | null } | null | undefined,
    execution: Execution | null | undefined,
    fallback = 'Automação removida',
  ): string {
    if (automation?.name) return automation.name;
    if (execution?.triggerType === TriggerType.PLAYGROUND) {
      return execution.playgroundConfig?.title?.trim() || 'Playground';
    }
    return fallback;
  }

  private resolveOriginSlug(
    automation: { slug?: string | null } | null | undefined,
    execution: Execution | null | undefined,
  ): string {
    if (automation?.slug) return automation.slug;
    if (execution?.triggerType === TriggerType.PLAYGROUND) return 'playground';
    return '';
  }

  private extractExtension(filename: string): string {
    const ext = path.extname(filename).toLowerCase();
    return ext || '.md';
  }

  private serializeSummary(artifact: ExecutionArtifact) {
    return {
      id: artifact.id,
      executionId: artifact.executionId,
      automationId: artifact.automationId,
      automationName: this.resolveOriginName(artifact.automation, artifact.execution),
      automationSlug: this.resolveOriginSlug(artifact.automation, artifact.execution),
      triggerType: artifact.execution?.triggerType ?? null,
      executionStatus: artifact.execution?.status ?? null,
      executionCreatedAt: artifact.execution?.createdAt ?? null,
      filename: artifact.filename,
      extension: this.extractExtension(artifact.filename),
      title: artifact.title,
      summary: artifact.summary,
      mimeType: artifact.mimeType,
      isBinary: Boolean(artifact.isBinary),
      sizeBytes: artifact.sizeBytes,
      storedInContainer: Boolean(artifact.storagePath),
      isPublic: artifact.isPublic,
      publicToken: artifact.publicToken,
      publicUrl: this.buildPublicArtifactUrl(artifact.publicToken),
      publicDownloadUrl: this.buildPublicArtifactDownloadUrl(artifact.publicToken),
      createdAt: artifact.createdAt,
      updatedAt: artifact.updatedAt,
    };
  }

  private async readInlineContent(
    artifact: ExecutionArtifact,
  ): Promise<{ content: string; contentTruncated: boolean }> {
    if (artifact.isBinary) {
      return { content: '', contentTruncated: false };
    }

    if (artifact.storagePath) {
      try {
        const fh = await open(artifact.storagePath, 'r');
        try {
          const st = await fh.stat();
          const toRead = Math.min(st.size, MAX_INLINE_PREVIEW_BYTES);
          const buf = Buffer.alloc(toRead);
          const { bytesRead } = await fh.read(buf, 0, toRead, 0);
          const decoder = new StringDecoder('utf8');
          const content = decoder.write(buf.subarray(0, bytesRead));
          return {
            content,
            contentTruncated: st.size > MAX_INLINE_PREVIEW_BYTES,
          };
        } finally {
          await fh.close();
        }
      } catch (err) {
        this.logger.warn(
          `Não foi possível ler storagePath "${artifact.storagePath}" do artefato ${artifact.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    // Retrocompatibilidade: artefatos legados armazenados na coluna content do PostgreSQL
    const legacy = artifact.content ?? '';
    const byteLen = Buffer.byteLength(legacy, 'utf8');
    if (byteLen <= MAX_INLINE_PREVIEW_BYTES) {
      return { content: legacy, contentTruncated: false };
    }
    const buf = Buffer.from(legacy, 'utf8').subarray(0, MAX_INLINE_PREVIEW_BYTES);
    const decoder = new StringDecoder('utf8');
    return {
      content: decoder.write(buf),
      contentTruncated: true,
    };
  }

  private async serializeDetail(artifact: ExecutionArtifact) {
    const { content, contentTruncated } = await this.readInlineContent(artifact);
    return {
      ...this.serializeSummary(artifact),
      content,
      contentTruncated,
    };
  }

  async list(filters?: {
    automationId?: string;
    executionId?: string;
    isPublic?: boolean;
    extension?: string;
    search?: string;
    page?: number | string;
    perPage?: number | string;
    limit?: number | string;
  }) {
    const { page, perPage, offset } = normalizePagination({
      page: filters?.page,
      perPage: filters?.perPage,
      limit: filters?.limit,
    });

    const qb = this.artifactsRepo
      .createQueryBuilder('artifact')
      .leftJoinAndSelect('artifact.automation', 'automation')
      .leftJoinAndSelect('artifact.execution', 'execution')
      .orderBy('artifact.createdAt', 'DESC');

    if (filters?.automationId === '__PLAYGROUND__') {
      qb.andWhere('execution.triggerType = :playgroundTrigger', {
        playgroundTrigger: TriggerType.PLAYGROUND,
      });
    } else if (filters?.automationId) {
      qb.andWhere('artifact.automationId = :automationId', {
        automationId: filters.automationId,
      });
    }
    if (filters?.executionId) {
      qb.andWhere('artifact.executionId = :executionId', {
        executionId: filters.executionId,
      });
    }
    if (filters?.isPublic !== undefined) {
      qb.andWhere('artifact.isPublic = :isPublic', { isPublic: filters.isPublic });
    }
    if (filters?.extension?.trim()) {
      const ext = normalizeExtension(filters.extension);
      if (ext) {
        qb.andWhere('LOWER(artifact.filename) LIKE :extPattern', {
          extPattern: `%${ext}`,
        });
      }
    }
    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(
        `(LOWER(artifact.title) LIKE :q OR LOWER(artifact.filename) LIKE :q OR LOWER(COALESCE(automation.name, '')) LIKE :q OR LOWER(COALESCE(automation.slug, '')) LIKE :q OR LOWER(COALESCE(execution.playground_config->>'title', '')) LIKE :q OR (execution.trigger_type = 'PLAYGROUND' AND 'playground' LIKE :q))`,
        { q },
      );
    }

    let effectivePage = page;
    let [items, total] = await qb.skip(offset).take(perPage).getManyAndCount();
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    if (items.length === 0 && total > 0 && page > totalPages) {
      effectivePage = totalPages;
      items = await qb
        .skip((effectivePage - 1) * perPage)
        .take(perPage)
        .getMany();
    }

    return buildPaginatedResult(
      items.map((item) => this.serializeSummary(item)),
      total,
      effectivePage,
      perPage,
    );
  }

  async findOne(id: string) {
    const artifact = await this.artifactsRepo.findOne({
      where: { id },
      relations: ['automation', 'execution'],
    });
    if (!artifact) {
      throw new NotFoundException('Artefato não encontrado.');
    }
    return this.serializeDetail(artifact);
  }

  async listByExecution(executionId: string) {
    const items = await this.artifactsRepo.find({
      where: { executionId },
      relations: ['automation', 'execution'],
      order: { createdAt: 'ASC', filename: 'ASC' },
    });
    return Promise.all(items.map((item) => this.serializeDetail(item)));
  }

  async resolveDownloadById(id: string): Promise<ArtifactDownloadSource> {
    const artifact = await this.artifactsRepo.findOne({ where: { id } });
    if (!artifact) {
      throw new NotFoundException('Artefato não encontrado.');
    }
    return this.buildDownloadSource(artifact);
  }

  async resolvePublicDownloadByToken(token: string): Promise<ArtifactDownloadSource> {
    const artifact = await this.artifactsRepo.findOne({
      where: { publicToken: token, isPublic: true },
    });
    if (!artifact) {
      throw new NotFoundException('Artefato não encontrado ou não disponível publicamente.');
    }
    return this.buildDownloadSource(artifact);
  }

  private async buildDownloadSource(artifact: ExecutionArtifact): Promise<ArtifactDownloadSource> {
    const safeDownloadName = path.basename(artifact.filename) || 'artefato';

    if (artifact.storagePath) {
      try {
        const st = await lstat(artifact.storagePath);
        if (st.isFile()) {
          return {
            filename: safeDownloadName,
            mimeType: artifact.mimeType || 'application/octet-stream',
            sizeBytes: st.size,
            stream: createReadStream(artifact.storagePath),
          };
        }
      } catch {
        // Fallback para coluna content caso o arquivo em disco não exista
      }
    }

    if (artifact.content !== null && artifact.content !== undefined) {
      const buf = Buffer.from(artifact.content, 'utf8');
      return {
        filename: safeDownloadName,
        mimeType: artifact.mimeType || 'text/markdown',
        sizeBytes: buf.byteLength,
        buffer: buf,
      };
    }

    throw new NotFoundException('O arquivo físico deste artefato não está mais disponível.');
  }

  async createManual(dto: CreateManualArtifactDto) {
    const execution = await this.executionsRepo.findOne({
      where: { id: dto.executionId },
      relations: ['automation', 'artifacts'],
    });
    if (!execution) {
      throw new NotFoundException('Execução não encontrada.');
    }

    const rawContent = (dto.content?.trim() || execution.aiResponse?.trim() || '').replace(
      /\r\n/g,
      '\n',
    );
    if (!rawContent) {
      throw new BadRequestException(
        'Esta execução não possui conteúdo de resposta disponível para gerar um artefato.',
      );
    }

    const maxBytes = DEFAULT_MAX_ARTIFACT_SIZE_MB * 1024 * 1024;
    const byteLength = Buffer.byteLength(rawContent, 'utf8');
    if (byteLength > maxBytes) {
      throw new BadRequestException(
        `O conteúdo do artefato excede o limite máximo de ${DEFAULT_MAX_ARTIFACT_SIZE_MB} MB.`,
      );
    }

    const fallbackTitle = `Relatório — ${execution.automation?.name || 'Execução'}`;
    const slugBase = (text: string) =>
      text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 120) || 'artefato';

    let baseFilename = dto.filename?.trim()
      ? dto.filename
          .trim()
          .replace(/[\\/]+/g, '-')
          .replace(/\.md$/i, '')
      : '';

    const parsed = parseMarkdownMetadata(
      rawContent,
      `${baseFilename || slugBase(dto.title?.trim() || fallbackTitle)}.md`,
    );

    const finalTitle = (dto.title?.trim() || parsed.title || fallbackTitle).slice(0, 240);
    if (!baseFilename) {
      baseFilename = slugBase(finalTitle);
    } else {
      baseFilename = slugBase(baseFilename);
    }

    const existingNames = new Set(
      (execution.artifacts ?? []).map((a) => a.filename.toLowerCase()),
    );
    let candidateName = `${baseFilename}.md`;
    let suffix = 2;
    while (existingNames.has(candidateName.toLowerCase())) {
      candidateName = `${baseFilename}-${suffix}.md`;
      suffix += 1;
    }

    const finalContent = parsed.body.trim() || rawContent;
    const finalSummary = dto.summary?.trim()
      ? dto.summary.trim().slice(0, 500)
      : parsed.summary;

    const execStorageDir = await this.ensureExecutionStorageDir(execution.id);
    const fileId = randomUUID();
    const safeDiskName = `${fileId}-${candidateName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const targetStoragePath = path.join(execStorageDir, safeDiskName);
    const contentBuffer = Buffer.from(finalContent, 'utf8');
    await writeFile(targetStoragePath, contentBuffer, { mode: 0o600 });
    await chmod(targetStoragePath, 0o600);

    const entity = this.artifactsRepo.create({
      executionId: execution.id,
      automationId: execution.automationId,
      filename: candidateName.slice(0, 180),
      title: finalTitle,
      summary: finalSummary,
      content: null,
      storagePath: targetStoragePath,
      isBinary: false,
      mimeType: 'text/markdown',
      sizeBytes: contentBuffer.byteLength,
      isPublic: Boolean(dto.isPublic),
      publicToken: generatePublicToken(),
    });

    const saved = await this.artifactsRepo.save(entity);

    if (!execution.publicArtifactsToken) {
      execution.publicArtifactsToken = generatePublicToken();
      await this.executionsRepo.update(execution.id, {
        publicArtifactsToken: execution.publicArtifactsToken,
      });
    }

    saved.automation = execution.automation;
    saved.execution = execution;
    return this.serializeDetail(saved);
  }

  async updateVisibility(id: string, isPublic: boolean) {
    const artifact = await this.artifactsRepo.findOne({
      where: { id },
      relations: ['automation', 'execution'],
    });
    if (!artifact) {
      throw new NotFoundException('Artefato não encontrado.');
    }
    artifact.isPublic = isPublic;
    const saved = await this.artifactsRepo.save(artifact);
    if (isPublic && artifact.execution && !artifact.execution.publicArtifactsToken) {
      const nextToken = generatePublicToken();
      artifact.execution.publicArtifactsToken = nextToken;
      await this.executionsRepo.update(artifact.execution.id, {
        publicArtifactsToken: nextToken,
      });
    }
    saved.automation = artifact.automation;
    saved.execution = artifact.execution;
    return this.serializeDetail(saved);
  }

  async remove(id: string) {
    const artifact = await this.artifactsRepo.findOne({ where: { id } });
    if (!artifact) {
      throw new NotFoundException('Artefato não encontrado.');
    }
    if (artifact.storagePath) {
      await rm(artifact.storagePath, { force: true }).catch(() => undefined);
    }
    await this.artifactsRepo.softDelete(artifact.id);
    return { deleted: true, id: artifact.id };
  }

  async getPublicArtifact(token: string) {
    const artifact = await this.artifactsRepo.findOne({
      where: { publicToken: token, isPublic: true },
      relations: ['automation', 'execution'],
    });
    if (!artifact) {
      throw new NotFoundException('Artefato não encontrado ou não disponível publicamente.');
    }

    const { content, contentTruncated } = await this.readInlineContent(artifact);

    return {
      publicToken: artifact.publicToken,
      title: artifact.title,
      filename: artifact.filename,
      extension: this.extractExtension(artifact.filename),
      summary: artifact.summary,
      content,
      contentTruncated,
      isBinary: Boolean(artifact.isBinary),
      mimeType: artifact.mimeType,
      sizeBytes: artifact.sizeBytes,
      downloadUrl: this.buildPublicArtifactDownloadUrl(artifact.publicToken),
      createdAt: artifact.createdAt,
      automationName: this.resolveOriginName(artifact.automation, artifact.execution, 'Trigger Ops'),
      executionStatus: artifact.execution?.status ?? null,
      executionDate:
        artifact.execution?.finishedAt ?? artifact.execution?.createdAt ?? artifact.createdAt,
    };
  }

  async getPublicExecutionArtifacts(token: string) {
    const execution = await this.executionsRepo.findOne({
      where: { publicArtifactsToken: token },
      relations: ['automation'],
    });
    if (!execution) {
      throw new NotFoundException('Artefatos não encontrados ou não disponíveis publicamente.');
    }

    const artifacts = await this.artifactsRepo.find({
      where: { executionId: execution.id, isPublic: true },
      order: { createdAt: 'ASC', filename: 'ASC' },
    });

    if (artifacts.length === 0) {
      throw new NotFoundException('Nenhum artefato público disponível para esta execução.');
    }

    const serializedArtifacts = await Promise.all(
      artifacts.map(async (a) => {
        const { content, contentTruncated } = await this.readInlineContent(a);
        return {
          publicToken: a.publicToken,
          title: a.title,
          filename: a.filename,
          extension: this.extractExtension(a.filename),
          summary: a.summary,
          content,
          contentTruncated,
          isBinary: Boolean(a.isBinary),
          mimeType: a.mimeType,
          sizeBytes: a.sizeBytes,
          downloadUrl: this.buildPublicArtifactDownloadUrl(a.publicToken),
          createdAt: a.createdAt,
        };
      }),
    );

    return {
      automationName: this.resolveOriginName(execution.automation, execution, 'Trigger Ops'),
      executionStatus: execution.status,
      executionDate: execution.finishedAt ?? execution.createdAt,
      artifacts: serializedArtifacts,
    };
  }

  private async walkCandidateFiles(currentDir: string, depth = 0): Promise<string[]> {
    if (depth > 2) return [];
    let entries;
    try {
      entries = await readdir(currentDir, { withFileTypes: true });
    } catch {
      return [];
    }

    const files: string[] = [];
    for (const entry of entries) {
      if (files.length >= MAX_ARTIFACT_FILES) break;
      // Ignora arquivos e diretórios ocultos (ex.: .DS_Store, .gitkeep, .tmp)
      if (entry.name.startsWith('.')) continue;

      const fullPath = path.join(currentDir, entry.name);
      let st;
      try {
        st = await lstat(fullPath);
      } catch {
        continue;
      }
      if (st.isSymbolicLink()) continue;

      if (st.isDirectory()) {
        const nested = await this.walkCandidateFiles(fullPath, depth + 1);
        files.push(...nested);
      } else if (st.isFile()) {
        files.push(fullPath);
      }
    }
    return files.slice(0, MAX_ARTIFACT_FILES);
  }

  async collectFromDirectory(params: {
    dir: string;
    execution: Execution;
    automation: { id: string | null; artifactsPublicByDefault?: boolean };
    sanitize: (raw: string) => string;
    allowedExtensions?: ArtifactExtensionRule[];
    maxFileSizeMb?: number;
    onLogLine?: (line: string) => void;
  }): Promise<ExecutionArtifact[]> {
    const {
      dir,
      execution,
      automation,
      sanitize,
      allowedExtensions,
      maxFileSizeMb,
      onLogLine,
    } = params;

    const filePaths = await this.walkCandidateFiles(dir);
    if (filePaths.length === 0) {
      return [];
    }

    filePaths.sort((a, b) => a.localeCompare(b));

    const rules = allowedExtensions ?? DEFAULT_ARTIFACT_EXTENSIONS;
    const enabledRules = rules.filter((r) => r.enabled);
    const maxMb = maxFileSizeMb ?? DEFAULT_MAX_ARTIFACT_SIZE_MB;
    const maxBytes = maxMb * 1024 * 1024;

    const savedArtifacts: ExecutionArtifact[] = [];
    const defaultPublic = Boolean(automation.artifactsPublicByDefault);
    let execStorageDir: string | null = null;

    for (const fullPath of filePaths) {
      try {
        const st = await lstat(fullPath);
        if (!st.isFile() || st.isSymbolicLink()) continue;
        if (st.size === 0) continue;

        const relativeName = path.relative(dir, fullPath).replace(/\\/g, '/').slice(0, 180);
        const matchedRule = resolveArtifactExtensionFromFilename(relativeName, enabledRules);

        if (!matchedRule) {
          const detectedExt = path.extname(relativeName).toLowerCase() || '(sem extensão)';
          onLogLine?.(
            `[trigger-ops] Artefato "${relativeName}" ignorado: a extensão "${detectedExt}" não está habilitada nas Configurações de Artefatos.`,
          );
          continue;
        }

        if (st.size > maxBytes) {
          onLogLine?.(
            `[trigger-ops] Artefato "${relativeName}" ignorado por exceder o limite configurado de ${maxMb} MB.`,
          );
          continue;
        }

        if (!execStorageDir) {
          execStorageDir = await this.ensureExecutionStorageDir(execution.id);
        }

        const fileUuid = randomUUID();
        const safeBaseName = path
          .basename(relativeName)
          .replace(/[^a-zA-Z0-9._-]/g, '_')
          .slice(0, 140);
        const targetStoragePath = path.join(execStorageDir, `${fileUuid}-${safeBaseName}`);

        let finalTitle = titleFromFilename(relativeName);
        let finalSummary: string | null = null;
        let finalSizeBytes = st.size;

        if (matchedRule.isBinary) {
          await copyFile(fullPath, targetStoragePath);
          await chmod(targetStoragePath, 0o600);
          finalSummary = matchedRule.label;
        } else {
          const rawContent = await readFile(fullPath, 'utf8');
          if (!rawContent.trim()) continue;

          const sanitizedRaw = sanitize(rawContent);
          let finalBody = sanitizedRaw;

          if (matchedRule.ext === '.md') {
            const parsed = parseMarkdownMetadata(sanitizedRaw, relativeName);
            finalBody = parsed.body.trim();
            if (!finalBody) continue;
            finalTitle = sanitize(parsed.title);
            finalSummary = parsed.summary ? sanitize(parsed.summary) : null;
          } else if (matchedRule.ext === '.csv' || matchedRule.ext === '.tsv') {
            finalSummary = summarizeTabularContent(
              sanitizedRaw,
              matchedRule.ext === '.tsv' ? '\t' : undefined,
            );
          } else if (matchedRule.ext === '.json' || matchedRule.ext === '.jsonl') {
            finalSummary = summarizeJsonContent(sanitizedRaw, matchedRule.ext);
          } else {
            const lineCount = sanitizedRaw.split(/\r?\n/).length;
            finalSummary = `${matchedRule.label} · ${lineCount} linha(s)`;
          }

          const outBuf = Buffer.from(finalBody, 'utf8');
          finalSizeBytes = outBuf.byteLength;
          await writeFile(targetStoragePath, outBuf, { mode: 0o600 });
          await chmod(targetStoragePath, 0o600);
        }

        const entity = this.artifactsRepo.create({
          executionId: execution.id,
          automationId: automation.id ?? null,
          filename: relativeName,
          title: finalTitle.slice(0, 240),
          summary: finalSummary ? finalSummary.slice(0, 500) : null,
          content: null,
          storagePath: targetStoragePath,
          isBinary: matchedRule.isBinary,
          mimeType: matchedRule.mimeType,
          sizeBytes: finalSizeBytes,
          isPublic: defaultPublic,
          publicToken: generatePublicToken(),
        });

        const saved = await this.artifactsRepo.save(entity);
        savedArtifacts.push(saved);
      } catch (err) {
        this.logger.warn(
          `Falha ao coletar artefato ${fullPath} da execução ${execution.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    if (savedArtifacts.length > 0) {
      if (!execution.publicArtifactsToken) {
        execution.publicArtifactsToken = generatePublicToken();
        await this.executionsRepo.update(execution.id, {
          publicArtifactsToken: execution.publicArtifactsToken,
        });
      }

      // Pós-processamento: resolve referências locais de imagens/arquivos em artefatos Markdown
      // (ex.: ![Evolução](./grafico-evolucao.png) -> URL pública ou autenticada do artefato correspondente)
      const mdArtifacts = savedArtifacts.filter(
        (a) => !a.isBinary && this.extractExtension(a.filename) === '.md' && a.storagePath,
      );
      if (mdArtifacts.length > 0 && savedArtifacts.length > 1) {
        const resolveSiblingUrl = (target: ExecutionArtifact): string =>
          target.isPublic
            ? this.buildPublicArtifactDownloadUrl(target.publicToken)
            : `${this.getAppUrl()}/api/artifacts/${target.id}/download`;

        const byRelative = new Map<string, ExecutionArtifact>();
        const byBasename = new Map<string, ExecutionArtifact>();
        for (const candidate of savedArtifacts) {
          const normRel = candidate.filename.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
          byRelative.set(normRel, candidate);
          const base = path.posix.basename(normRel);
          if (!byBasename.has(base)) {
            byBasename.set(base, candidate);
          }
        }

        for (const mdArt of mdArtifacts) {
          try {
            const currentMd = await readFile(mdArt.storagePath!, 'utf8');
            const mdDir = path.posix.dirname(mdArt.filename.replace(/\\/g, '/'));
            let replaced = false;

            const rewritten = currentMd.replace(
              /(!?\[[^\]]*\])\(([^)\s]+)(?:\s+"([^"]*)")?\)/g,
              (fullMatch, labelPart: string, rawTarget: string, titleAttr?: string) => {
                const trimmedTarget = rawTarget.trim();
                if (
                  !trimmedTarget ||
                  /^(https?:|mailto:|data:|#)/i.test(trimmedTarget) ||
                  trimmedTarget.startsWith('/api/')
                ) {
                  return fullMatch;
                }

                const cleanRel = trimmedTarget
                  .split(/[?#]/)[0]
                  .replace(/\\/g, '/')
                  .replace(/^file:\/\/\/tmp\/runs\/[^/]+\/artifacts\//i, '')
                  .replace(/^\.\//, '');
                if (!cleanRel) return fullMatch;

                const joined = path.posix
                  .normalize(mdDir && mdDir !== '.' ? `${mdDir}/${cleanRel}` : cleanRel)
                  .replace(/^\.\//, '')
                  .toLowerCase();

                const matched =
                  byRelative.get(joined) ??
                  byRelative.get(cleanRel.toLowerCase()) ??
                  byBasename.get(path.posix.basename(cleanRel).toLowerCase());

                if (!matched || matched.id === mdArt.id) {
                  return fullMatch;
                }

                replaced = true;
                const resolvedUrl = resolveSiblingUrl(matched);
                return titleAttr
                  ? `${labelPart}(${resolvedUrl} "${titleAttr}")`
                  : `${labelPart}(${resolvedUrl})`;
              },
            );

            if (replaced && rewritten !== currentMd) {
              const nextBuf = Buffer.from(rewritten, 'utf8');
              await writeFile(mdArt.storagePath!, nextBuf, { mode: 0o600 });
              await chmod(mdArt.storagePath!, 0o600);
              mdArt.sizeBytes = nextBuf.byteLength;
              await this.artifactsRepo.update(mdArt.id, { sizeBytes: nextBuf.byteLength });
            }
          } catch (rewriteErr) {
            this.logger.warn(
              `Falha ao resolver referências relativas no artefato Markdown ${mdArt.id}: ${
                rewriteErr instanceof Error ? rewriteErr.message : String(rewriteErr)
              }`,
            );
          }
        }
      }

      const namesList = savedArtifacts.map((a) => a.filename).join(', ');
      onLogLine?.(
        `[trigger-ops] ${savedArtifacts.length} artefato(s) coletado(s) e armazenado(s) no container (${namesList})${
          defaultPublic ? ' [público]' : ' [privado]'
        }.`,
      );
    }

    return savedArtifacts;
  }
}
