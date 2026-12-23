import { Body, Controller, Delete, Get, MessageEvent, Param, Patch, Post, Query, Sse } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { AuthenticatedPrincipal, CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { ChannelsService } from '../channels/channels.service';
import { ExecutionStatus, TriggerType, UserRole } from '../database/entities';
import {
  BulkExecutionIdsDto,
  BulkExecutionResolutionDto,
  UpdateExecutionResolutionDto,
} from './dto/execution-resolution.dto';
import { PlaygroundExecuteDto } from './dto/playground-execute.dto';
import { ExecutionMetricsService } from './execution-metrics.service';
import { ExecutionsService } from './executions.service';

@ApiTags('Executions')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('executions')
export class ExecutionsController {
  constructor(
    private readonly executionsService: ExecutionsService,
    private readonly executionMetricsService: ExecutionMetricsService,
    private readonly channelsService: ChannelsService,
  ) {}

  @Get()
  @ApiQuery({ name: 'automationId', required: false })
  @ApiQuery({
    name: 'status',
    enum: ExecutionStatus,
    isArray: true,
    required: false,
    description: 'Um ou mais status separados por vírgula ou repetidos na query string',
  })
  @ApiQuery({ name: 'triggerType', enum: TriggerType, required: false })
  @ApiQuery({ name: 'hasArtifacts', enum: ['true', 'false'], required: false })
  @ApiQuery({ name: 'isResolved', enum: ['true', 'false'], required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'perPage', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOperation({ summary: 'Lista o histórico de execuções com paginação' })
  list(
    @Query('automationId') automationId?: string,
    @Query('status') status?: string | string[],
    @Query('triggerType') triggerType?: TriggerType,
    @Query('hasArtifacts') hasArtifacts?: string,
    @Query('isResolved') isResolved?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('perPage') perPage?: string,
    @Query('limit') limit?: string,
  ) {
    const validStatuses = new Set<string>(Object.values(ExecutionStatus));
    const parsedStatuses = (Array.isArray(status) ? status : status ? [status] : [])
      .flatMap((item) => item.split(','))
      .map((item) => item.trim())
      .filter((item): item is ExecutionStatus => validStatuses.has(item));

    return this.executionsService.list({
      automationId,
      status: parsedStatuses.length > 0 ? parsedStatuses : undefined,
      triggerType,
      hasArtifacts:
        hasArtifacts === 'true' ? true : hasArtifacts === 'false' ? false : undefined,
      isResolved:
        isResolved === 'true' ? true : isResolved === 'false' ? false : undefined,
      search,
      page,
      perPage,
      limit,
    });
  }

  @Post('playground')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Executa uma configuração volátil de Playground (registra histórico e artefatos)' })
  executePlayground(@Body() dto: PlaygroundExecuteDto, @CurrentUser() user?: AuthenticatedPrincipal) {
    return this.executionsService.executePlayground(
      dto,
      user?.email ?? user?.name ?? 'playground',
    );
  }

  @Patch('bulk/resolution')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Marca múltiplas execuções como resolvidas ou em aberto' })
  bulkUpdateResolution(@Body() dto: BulkExecutionResolutionDto, @CurrentUser() user?: AuthenticatedPrincipal) {
    return this.executionsService.bulkUpdateResolution(
      dto.ids,
      dto.isResolved,
      user?.email ?? user?.name ?? 'operador',
    );
  }

  @Post('bulk/delete')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Remove (soft delete) múltiplas execuções selecionadas do histórico' })
  bulkRemove(@Body() dto: BulkExecutionIdsDto) {
    return this.executionsService.bulkRemove(dto.ids);
  }

  @Get('metrics')
  @ApiQuery({ name: 'days', required: false, type: Number })
  @ApiQuery({
    name: 'sourceScope',
    required: false,
    description: "'all' | 'automations' | 'playground' | UUID de uma automação",
  })
  @ApiQuery({ name: 'timezone', required: false, type: String })
  @ApiQuery({ name: 'excludeSkipped', required: false, enum: ['true', 'false'] })
  @ApiOperation({
    summary:
      'Obtém métricas analíticas consolidadas do Trigger Ops (modelos, automações, artefatos, atenção/resolução e horários)',
  })
  getMetrics(
    @Query('days') days?: string,
    @Query('sourceScope') sourceScope?: string,
    @Query('timezone') timezone?: string,
    @Query('excludeSkipped') excludeSkipped?: string,
  ) {
    const parsedDays =
      days !== undefined && days !== '' ? parseInt(days, 10) : undefined;
    return this.executionMetricsService.getMetrics({
      days: Number.isFinite(parsedDays) ? parsedDays : null,
      sourceScope: sourceScope || 'all',
      timezone,
      excludeSkipped: excludeSkipped === 'false' ? false : true,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtém detalhes completos de uma execução (logs, resposta IA, entregas)' })
  findOne(@Param('id') id: string) {
    return this.executionsService.findOne(id);
  }

  @Sse(':id/stream')
  @ApiOperation({ summary: 'Streaming em tempo real dos logs de uma execução via SSE' })
  stream(@Param('id') id: string): Observable<MessageEvent> {
    return this.executionsService.createLogStream(id);
  }

  @Post(':id/rerun')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({
    summary:
      'Re-executa um registro existente criando uma nova execução com os mesmos parâmetros',
  })
  rerun(@Param('id') id: string, @CurrentUser() user?: AuthenticatedPrincipal) {
    return this.executionsService.rerun(id, {
      triggeredBy: user?.email ?? user?.name ?? 'operador',
      authType: user?.authType,
    });
  }

  @Post(':id/cancel')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Solicita cancelamento de uma execução em andamento ou na fila' })
  cancel(@Param('id') id: string) {
    return this.executionsService.cancel(id);
  }

  @Post(':id/redeliver/:channelId')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Reenvia manualmente a notificação de uma execução para um canal' })
  redeliver(@Param('id') id: string, @Param('channelId') channelId: string) {
    return this.channelsService.redeliver(id, channelId);
  }

  @Patch(':id/resolution')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Marca uma execução como resolvida ou volta para em aberto' })
  updateResolution(
    @Param('id') id: string,
    @Body() dto: UpdateExecutionResolutionDto,
    @CurrentUser() user?: AuthenticatedPrincipal,
  ) {
    return this.executionsService.updateResolution(
      id,
      dto.isResolved,
      user?.email ?? user?.name ?? 'operador',
    );
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Remove (soft delete) uma execução do histórico' })
  remove(@Param('id') id: string) {
    return this.executionsService.remove(id);
  }
}
