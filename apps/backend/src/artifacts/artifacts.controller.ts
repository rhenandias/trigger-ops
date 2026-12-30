import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../auth/public.decorator';
import { Roles } from '../auth/roles.decorator';
import { UserRole } from '../database/entities';
import { ArtifactDownloadSource, ArtifactsService } from './artifacts.service';
import { CreateManualArtifactDto, UpdateArtifactVisibilityDto } from './dto/artifact.dto';

function sendArtifactDownload(
  res: Response,
  source: ArtifactDownloadSource,
  options?: { forceAttachment?: boolean },
) {
  const asciiFallback = source.filename.replace(/[^\x20-\x7E]+/g, '_').replace(/["\\]/g, '_');
  const utf8Encoded = encodeURIComponent(source.filename);
  const mimeHeader = source.mimeType.startsWith('text/') ||
    source.mimeType === 'application/json' ||
    source.mimeType === 'application/sql' ||
    source.mimeType === 'application/yaml' ||
    source.mimeType === 'application/xml' ||
    source.mimeType === 'application/x-ndjson' ||
    source.mimeType === 'image/svg+xml'
    ? `${source.mimeType}; charset=utf-8`
    : source.mimeType;

  const isInlineSafeImage =
    !options?.forceAttachment &&
    ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(
      source.mimeType.toLowerCase(),
    );
  const dispositionType = isInlineSafeImage ? 'inline' : 'attachment';

  res.setHeader('Content-Type', mimeHeader);
  res.setHeader('Content-Length', String(source.sizeBytes));
  res.setHeader(
    'Content-Disposition',
    `${dispositionType}; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`,
  );
  res.setHeader(
    'Cache-Control',
    isInlineSafeImage ? 'public, max-age=3600' : 'private, no-store',
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (isInlineSafeImage) {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  }

  if (source.stream) {
    source.stream.on('error', () => {
      if (!res.headersSent) {
        res.status(404).json({ message: 'Erro ao ler arquivo do artefato.' });
      } else {
        res.end();
      }
    });
    source.stream.pipe(res);
    return;
  }

  res.send(source.buffer ?? Buffer.alloc(0));
}

@ApiTags('Artefatos')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('artifacts')
export class ArtifactsController {
  constructor(private readonly artifactsService: ArtifactsService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Gera manualmente um artefato Markdown vinculado a uma execução' })
  createManual(@Body() dto: CreateManualArtifactDto) {
    return this.artifactsService.createManual(dto);
  }

  @Get()
  @ApiOperation({ summary: 'Lista artefatos gerados pelas execuções com paginação' })
  @ApiQuery({ name: 'automationId', required: false })
  @ApiQuery({ name: 'executionId', required: false })
  @ApiQuery({ name: 'isPublic', required: false, enum: ['true', 'false'] })
  @ApiQuery({ name: 'extension', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'perPage', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  list(
    @Query('automationId') automationId?: string,
    @Query('executionId') executionId?: string,
    @Query('isPublic') isPublic?: string,
    @Query('extension') extension?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('perPage') perPage?: string,
    @Query('limit') limit?: string,
  ) {
    return this.artifactsService.list({
      automationId: automationId || undefined,
      executionId: executionId || undefined,
      isPublic: isPublic === 'true' ? true : isPublic === 'false' ? false : undefined,
      extension: extension || undefined,
      search: search || undefined,
      page,
      perPage,
      limit,
    });
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Faz o download direto do arquivo do artefato' })
  async download(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query('download') forceDownload: string | undefined,
    @Res() res: Response,
  ) {
    const source = await this.artifactsService.resolveDownloadById(id);
    sendArtifactDownload(res, source, {
      forceAttachment: forceDownload === '1' || forceDownload === 'true',
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retorna detalhes e prévia do conteúdo de um artefato' })
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.artifactsService.findOne(id);
  }

  @Patch(':id/visibility')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Alterna visibilidade pública/privada de um artefato' })
  updateVisibility(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateArtifactVisibilityDto,
  ) {
    return this.artifactsService.updateVisibility(id, dto.isPublic);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Remove um artefato (soft-delete e limpeza em disco)' })
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.artifactsService.remove(id);
  }
}

@ApiTags('Artefatos Públicos')
@Public()
@Controller('public')
export class PublicArtifactsController {
  constructor(private readonly artifactsService: ArtifactsService) {}

  @Get('artifacts/:token/download')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @ApiOperation({ summary: 'Faz o download direto (ou exibição inline de imagem) de um artefato público pelo token' })
  async downloadPublicArtifact(
    @Param('token') token: string,
    @Query('download') forceDownload: string | undefined,
    @Res() res: Response,
  ) {
    const source = await this.artifactsService.resolvePublicDownloadByToken(token);
    sendArtifactDownload(res, source, {
      forceAttachment: forceDownload === '1' || forceDownload === 'true',
    });
  }

  @Get('artifacts/:token')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Visualiza um artefato público pelo token' })
  getPublicArtifact(@Param('token') token: string) {
    return this.artifactsService.getPublicArtifact(token);
  }

  @Get('executions/:token/artifacts')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Lista os artefatos públicos associados a uma execução' })
  getPublicExecutionArtifacts(@Param('token') token: string) {
    return this.artifactsService.getPublicExecutionArtifacts(token);
  }
}
