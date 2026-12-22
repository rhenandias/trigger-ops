import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { AuthenticatedPrincipal, CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { TriggerType, UserRole } from '../database/entities';
import { AutomationsService } from './automations.service';
import {
  CreateAutomationDto,
  RunAutomationDto,
  UpdateAutomationDto,
} from './dto/automation.dto';

@ApiTags('Automations')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('automations')
export class AutomationsController {
  constructor(private readonly automationsService: AutomationsService) {}

  @Get()
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'executionMode', required: false })
  @ApiQuery({ name: 'status', required: false, enum: ['ENABLED', 'DISABLED'] })
  @ApiQuery({ name: 'trigger', required: false, enum: ['CRON', 'WEBHOOK', 'MANUAL_ONLY'] })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'perPage', required: false, type: Number })
  @ApiOperation({ summary: 'Lista as Automações cadastradas com paginação' })
  list(
    @Query('category') category?: string,
    @Query('executionMode') executionMode?: string,
    @Query('status') status?: string,
    @Query('trigger') trigger?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('perPage') perPage?: string,
  ) {
    return this.automationsService.list({
      category,
      executionMode,
      status,
      trigger,
      search,
      page,
      perPage,
    });
  }

  @Get(':idOrSlug')
  @ApiOperation({ summary: 'Obtém detalhes completos de uma Automação por ID ou slug' })
  findOne(@Param('idOrSlug') idOrSlug: string) {
    return this.automationsService.findOne(idOrSlug);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Cria uma nova Automação' })
  create(@Body() dto: CreateAutomationDto) {
    return this.automationsService.create(dto);
  }

  @Put(':idOrSlug')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Atualiza uma Automação existente' })
  update(@Param('idOrSlug') idOrSlug: string, @Body() dto: UpdateAutomationDto) {
    return this.automationsService.update(idOrSlug, dto);
  }

  @Patch(':idOrSlug/toggle')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Ativa ou pausa uma Automação' })
  toggle(@Param('idOrSlug') idOrSlug: string) {
    return this.automationsService.toggle(idOrSlug);
  }

  @Delete(':idOrSlug')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Remove (soft delete) uma Automação' })
  remove(@Param('idOrSlug') idOrSlug: string) {
    return this.automationsService.remove(idOrSlug);
  }

  @Post(':idOrSlug/run')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Enfileira execução manual ou via API de uma Automação' })
  run(
    @Param('idOrSlug') idOrSlug: string,
    @Body() dto: RunAutomationDto,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    const triggerType = user.authType === 'api_key' ? TriggerType.API : TriggerType.MANUAL;
    return this.automationsService.runManual(
      idOrSlug,
      dto.args ?? {},
      user.email,
      triggerType,
      dto.attachmentIds,
    );
  }
}
