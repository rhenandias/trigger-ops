import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import type { Response } from 'express';
import { mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import * as os from 'os';
import * as path from 'path';
import { AuthenticatedPrincipal, CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { AttachmentScope, UserRole } from '../database/entities';
import {
  AttachmentDownloadSource,
  AttachmentsService,
  UploadedMultipartFile,
} from './attachments.service';

const MAX_HARD_UPLOAD_BYTES = 200 * 1024 * 1024; // 200 MB (teto máximo configurável em Settings)

function resolveMulterTempDir(): string {
  const explicit = (process.env.ATTACHMENTS_BASE_DIR || '').trim();
  const artifactsBase = (process.env.ARTIFACTS_BASE_DIR || '/data/artifacts').trim();
  const preferred = path.join(explicit || path.join(artifactsBase, '_attachments'), '_tmp');
  try {
    mkdirSync(preferred, { recursive: true, mode: 0o700 });
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), 'trigger-ops-attachments', '_tmp');
    mkdirSync(fallback, { recursive: true, mode: 0o700 });
    return fallback;
  }
}

function sendAttachmentDownload(res: Response, source: AttachmentDownloadSource) {
  const asciiFallback = source.filename.replace(/[^\x20-\x7E]+/g, '_').replace(/["\\]/g, '_');
  const utf8Encoded = encodeURIComponent(source.filename);
  const mimeHeader =
    source.mimeType.startsWith('text/') ||
    source.mimeType === 'application/json' ||
    source.mimeType === 'application/sql' ||
    source.mimeType === 'application/yaml' ||
    source.mimeType === 'application/xml' ||
    source.mimeType === 'application/x-ndjson'
      ? `${source.mimeType}; charset=utf-8`
      : source.mimeType;

  res.setHeader('Content-Type', mimeHeader);
  res.setHeader('Content-Length', String(source.sizeBytes));
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`,
  );
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  source.stream.on('error', () => {
    if (!res.headersSent) {
      res.status(404).json({ message: 'Erro ao ler arquivo do anexo.' });
    } else {
      res.end();
    }
  });
  source.stream.pipe(res);
}

@ApiTags('Anexos')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('attachments')
export class AttachmentsController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Faz upload de um arquivo de anexo para uso em Automações, Execuções ou Playground',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        scope: {
          type: 'string',
          enum: [AttachmentScope.AUTOMATION, AttachmentScope.EXECUTION],
          default: AttachmentScope.EXECUTION,
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          cb(null, resolveMulterTempDir());
        },
        filename: (_req, _file, cb) => {
          cb(null, `upload-${randomUUID()}.part`);
        },
      }),
      limits: {
        fileSize: MAX_HARD_UPLOAD_BYTES,
      },
    }),
  )
  async upload(
    @UploadedFile() file: UploadedMultipartFile | undefined,
    @Body('scope') rawScope: string | undefined,
    @CurrentUser() user?: AuthenticatedPrincipal,
  ) {
    let scope = AttachmentScope.EXECUTION;
    if (rawScope !== undefined && rawScope !== '') {
      if (rawScope === AttachmentScope.AUTOMATION || rawScope === AttachmentScope.EXECUTION) {
        scope = rawScope;
      } else {
        throw new BadRequestException('Escopo de anexo inválido. Use AUTOMATION ou EXECUTION.');
      }
    }

    return this.attachmentsService.uploadFile(file, {
      scope,
      uploadedBy: user?.email ?? null,
    });
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Faz o download autenticado de um anexo pelo ID' })
  async download(@Param('id', new ParseUUIDPipe()) id: string, @Res() res: Response) {
    const source = await this.attachmentsService.resolveDownloadById(id);
    sendAttachmentDownload(res, source);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Remove um anexo (soft-delete e limpeza do arquivo físico no container)' })
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.attachmentsService.remove(id);
  }
}
