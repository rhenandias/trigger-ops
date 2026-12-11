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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator';
import { Roles } from '../auth/roles.decorator';
import { UserRole } from '../database/entities';
import { ArtifactsService } from './artifacts.service';
import { CreateManualArtifactDto, UpdateArtifactVisibilityDto } from './dto/artifact.dto';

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
  @ApiOperation({ summary: 'Lista artefatos gerados pelas execuções' })
  @ApiQuery({ name: 'automationId', required: false })
  @ApiQuery({ name: 'executionId', required: false })
  @ApiQuery({ name: 'isPublic', required: false, enum: ['true', 'false'] })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'limit', required: false })
  list(
    @Query('automationId') automationId?: string,
    @Query('executionId') executionId?: string,
    @Query('isPublic') isPublic?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    return this.artifactsService.list({
      automationId: automationId || undefined,
      executionId: executionId || undefined,
      isPublic: isPublic === 'true' ? true : isPublic === 'false' ? false : undefined,
      search: search || undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retorna detalhes e conteúdo Markdown de um artefato' })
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
  @ApiOperation({ summary: 'Remove um artefato (soft-delete)' })
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.artifactsService.remove(id);
  }
}

@ApiTags('Artefatos Públicos')
@Public()
@Controller('public')
export class PublicArtifactsController {
  constructor(private readonly artifactsService: ArtifactsService) {}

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
