import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { lstat, readdir, readFile } from 'fs/promises';
import * as path from 'path';
import { Repository } from 'typeorm';
import { Execution, ExecutionArtifact, TriggerType } from '../database/entities';
import { CreateManualArtifactDto } from './dto/artifact.dto';

const MAX_ARTIFACT_FILES = 20;
const MAX_ARTIFACT_BYTES = 1024 * 1024; // 1 MB por arquivo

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

@Injectable()
export class ArtifactsService {
  private readonly logger = new Logger(ArtifactsService.name);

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

  buildPublicArtifactUrl(publicToken: string): string {
    return `${this.getAppUrl()}/p/artifacts/${publicToken}`;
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
      title: artifact.title,
      summary: artifact.summary,
      mimeType: artifact.mimeType,
      sizeBytes: artifact.sizeBytes,
      isPublic: artifact.isPublic,
      publicToken: artifact.publicToken,
      publicUrl: this.buildPublicArtifactUrl(artifact.publicToken),
      createdAt: artifact.createdAt,
      updatedAt: artifact.updatedAt,
    };
  }

  private serializeDetail(artifact: ExecutionArtifact) {
    return {
      ...this.serializeSummary(artifact),
      content: artifact.content,
    };
  }

  async list(filters?: {
    automationId?: string;
    executionId?: string;
    isPublic?: boolean;
    search?: string;
    limit?: number;
  }) {
    const qb = this.artifactsRepo
      .createQueryBuilder('artifact')
      .leftJoinAndSelect('artifact.automation', 'automation')
      .leftJoinAndSelect('artifact.execution', 'execution')
      .orderBy('artifact.createdAt', 'DESC')
      .take(Math.min(filters?.limit || 100, 300));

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
    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(
        `(LOWER(artifact.title) LIKE :q OR LOWER(artifact.filename) LIKE :q OR LOWER(COALESCE(automation.name, '')) LIKE :q OR LOWER(COALESCE(automation.slug, '')) LIKE :q OR LOWER(COALESCE(execution.playground_config->>'title', '')) LIKE :q OR (execution.trigger_type = 'PLAYGROUND' AND 'playground' LIKE :q))`,
        { q },
      );
    }

    const items = await qb.getMany();
    return items.map((item) => this.serializeSummary(item));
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
    return items.map((item) => this.serializeDetail(item));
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

    const byteLength = Buffer.byteLength(rawContent, 'utf8');
    if (byteLength > MAX_ARTIFACT_BYTES) {
      throw new BadRequestException('O conteúdo do artefato excede o limite máximo de 1 MB.');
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

    const entity = this.artifactsRepo.create({
      executionId: execution.id,
      automationId: execution.automationId,
      filename: candidateName.slice(0, 180),
      title: finalTitle,
      summary: finalSummary,
      content: finalContent,
      mimeType: 'text/markdown',
      sizeBytes: Buffer.byteLength(finalContent, 'utf8'),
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

    return {
      title: artifact.title,
      filename: artifact.filename,
      summary: artifact.summary,
      content: artifact.content,
      mimeType: artifact.mimeType,
      sizeBytes: artifact.sizeBytes,
      createdAt: artifact.createdAt,
      automationName: this.resolveOriginName(artifact.automation, artifact.execution, 'Trigger Ops'),
      executionStatus: artifact.execution?.status ?? null,
      executionDate: artifact.execution?.finishedAt ?? artifact.execution?.createdAt ?? artifact.createdAt,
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

    return {
      automationName: this.resolveOriginName(execution.automation, execution, 'Trigger Ops'),
      executionStatus: execution.status,
      executionDate: execution.finishedAt ?? execution.createdAt,
      artifacts: artifacts.map((a) => ({
        publicToken: a.publicToken,
        title: a.title,
        filename: a.filename,
        summary: a.summary,
        content: a.content,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        createdAt: a.createdAt,
      })),
    };
  }

  private async walkMarkdownFiles(baseDir: string, currentDir: string, depth = 0): Promise<string[]> {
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
      const fullPath = path.join(currentDir, entry.name);
      // Ignora symlinks por segurança
      let st;
      try {
        st = await lstat(fullPath);
      } catch {
        continue;
      }
      if (st.isSymbolicLink()) continue;

      if (st.isDirectory()) {
        const nested = await this.walkMarkdownFiles(baseDir, fullPath, depth + 1);
        files.push(...nested);
      } else if (st.isFile() && /\.md$/i.test(entry.name)) {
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
    onLogLine?: (line: string) => void;
  }): Promise<ExecutionArtifact[]> {
    const { dir, execution, automation, sanitize, onLogLine } = params;

    const filePaths = await this.walkMarkdownFiles(dir, dir);
    if (filePaths.length === 0) {
      return [];
    }

    filePaths.sort((a, b) => a.localeCompare(b));

    const savedArtifacts: ExecutionArtifact[] = [];
    const defaultPublic = Boolean(automation.artifactsPublicByDefault);

    for (const fullPath of filePaths) {
      try {
        const st = await lstat(fullPath);
        if (!st.isFile() || st.isSymbolicLink()) continue;
        if (st.size === 0) continue;
        if (st.size > MAX_ARTIFACT_BYTES) {
          onLogLine?.(
            `[trigger-ops] Artefato "${path.basename(fullPath)}" ignorado por exceder o limite de 1 MB.`,
          );
          continue;
        }

        const rawContent = await readFile(fullPath, 'utf8');
        if (!rawContent.trim()) continue;

        const relativeName = path.relative(dir, fullPath).replace(/\\/g, '/').slice(0, 180);
        const sanitizedRaw = sanitize(rawContent);
        const parsed = parseMarkdownMetadata(sanitizedRaw, relativeName);
        const finalContent = parsed.body.trim();
        if (!finalContent) continue;

        const entity = this.artifactsRepo.create({
          executionId: execution.id,
          automationId: automation.id ?? null,
          filename: relativeName,
          title: sanitize(parsed.title),
          summary: parsed.summary ? sanitize(parsed.summary) : null,
          content: finalContent,
          mimeType: 'text/markdown',
          sizeBytes: Buffer.byteLength(finalContent, 'utf8'),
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
      onLogLine?.(
        `[trigger-ops] ${savedArtifacts.length} artefato(s) coletado(s) e salvo(s)${
          defaultPublic ? ' (público)' : ' (privado)'
        }.`,
      );
    }

    return savedArtifacts;
  }
}
