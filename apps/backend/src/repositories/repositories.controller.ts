import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { UserRole } from '../database/entities';
import {
  AddRepositoriesDto,
  CreateGitProviderDto,
  DiscoverGitProviderDto,
  UpdateGitProviderDto,
} from './dto/repositories.dto';
import { MetricsBranchScope, RepositoryMetricsService } from './repository-metrics.service';
import { RepositoriesService } from './repositories.service';

@ApiTags('Code Repositories')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('repositories')
export class RepositoriesController {
  constructor(
    private readonly repositoriesService: RepositoriesService,
    private readonly repositoryMetricsService: RepositoryMetricsService,
  ) {}

  @Get('metrics')
  @ApiOperation({
    summary:
      'Extrai métricas de histórico Git dos repositórios locais (commits, churn, autores, horários, dias da semana e branches abertas)',
  })
  @ApiQuery({ name: 'repositoryId', required: false, description: 'Filtra por um repositório específico (UUID)' })
  @ApiQuery({ name: 'days', required: false, description: 'Janela em dias (ex.: 7, 30, 90, 180, 365; 0 = todo o histórico)' })
  @ApiQuery({ name: 'branchScope', required: false, enum: ['default', 'all'] })
  @ApiQuery({ name: 'timezone', required: false, description: 'Fuso horário IANA (ex.: America/Sao_Paulo)' })
  @ApiQuery({ name: 'excludeMerges', required: false, enum: ['true', 'false'] })
  getMetrics(
    @Query('repositoryId') repositoryId?: string,
    @Query('days') days?: string,
    @Query('branchScope') branchScope?: string,
    @Query('timezone') timezone?: string,
    @Query('excludeMerges') excludeMerges?: string,
  ) {
    const parsedDays =
      days !== undefined && days !== '' ? parseInt(days, 10) : 90;
    const normalizedScope: MetricsBranchScope =
      branchScope === 'all' ? 'all' : 'default';

    return this.repositoryMetricsService.getMetrics({
      repositoryId: repositoryId?.trim() || undefined,
      days: Number.isFinite(parsedDays) && parsedDays > 0 ? parsedDays : null,
      branchScope: normalizedScope,
      timezone: timezone?.trim() || undefined,
      excludeMerges: excludeMerges === 'true',
    });
  }

  @Get('provider-types')
  @ApiOperation({ summary: 'Lista tipos de provedores Git suportados' })
  listProviderTypes() {
    return this.repositoriesService.listProviderTypes();
  }

  @Get('providers')
  @ApiQuery({ name: 'providerType', required: false })
  @ApiQuery({ name: 'accountType', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'perPage', required: false, type: Number })
  @ApiOperation({ summary: 'Lista provedores Git conectados (sem segredos) com paginação' })
  listProviders(
    @Query('providerType') providerType?: string,
    @Query('accountType') accountType?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('perPage') perPage?: string,
  ) {
    return this.repositoriesService.listProviders({
      providerType,
      accountType,
      search,
      page,
      perPage,
    });
  }

  @Post('providers/discover')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Valida credenciais do app e descobre instalações/organizações' })
  discoverInstallations(@Body() dto: DiscoverGitProviderDto) {
    return this.repositoriesService.discoverInstallations(dto);
  }

  @Post('providers')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Cadastra novo provedor Git' })
  createProvider(@Body() dto: CreateGitProviderDto) {
    return this.repositoriesService.createProvider(dto);
  }

  @Put('providers/:id')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Atualiza configuração ou segredos de um provedor Git' })
  updateProvider(@Param('id') id: string, @Body() dto: UpdateGitProviderDto) {
    return this.repositoriesService.updateProvider(id, dto);
  }

  @Post('providers/:id/test')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Testa conectividade com um provedor Git cadastrado' })
  testProvider(@Param('id') id: string) {
    return this.repositoriesService.testProvider(id);
  }

  @Delete('providers/:id')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Remove um provedor Git e seus repositórios locais' })
  deleteProvider(@Param('id') id: string) {
    return this.repositoriesService.deleteProvider(id);
  }

  @Get('providers/:id/remote')
  @ApiOperation({ summary: 'Lista repositórios remotos acessíveis pelo provedor Git' })
  listRemoteRepositories(@Param('id') id: string) {
    return this.repositoriesService.listRemoteRepositories(id);
  }

  @Get()
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'visibility', enum: ['PRIVATE', 'PUBLIC'], required: false })
  @ApiQuery({ name: 'providerId', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'perPage', required: false, type: Number })
  @ApiOperation({ summary: 'Lista repositórios de código clonados localmente com paginação' })
  listRepositories(
    @Query('status') status?: string,
    @Query('visibility') visibility?: string,
    @Query('providerId') providerId?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('perPage') perPage?: string,
  ) {
    return this.repositoriesService.listRepositories({
      status,
      visibility,
      providerId,
      search,
      page,
      perPage,
    });
  }

  @Post('add')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Adiciona e enfileira o clone de novos repositórios' })
  addRepositories(@Body() dto: AddRepositoriesDto) {
    return this.repositoriesService.addRepositories(dto);
  }

  @Post('sync-all')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Enfileira sincronização de todos os repositórios baixados' })
  syncAll() {
    return this.repositoriesService.syncAll();
  }

  @Post(':id/sync')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Enfileira sincronização de um repositório específico' })
  syncOne(@Param('id') id: string) {
    return this.repositoriesService.syncRepository(id);
  }

  @Get(':id/metrics')
  @ApiOperation({
    summary: 'Extrai métricas de histórico Git de um repositório específico',
  })
  @ApiQuery({ name: 'days', required: false, description: 'Janela em dias (ex.: 7, 30, 90, 180, 365; 0 = todo o histórico)' })
  @ApiQuery({ name: 'branchScope', required: false, enum: ['default', 'all'] })
  @ApiQuery({ name: 'timezone', required: false, description: 'Fuso horário IANA (ex.: America/Sao_Paulo)' })
  @ApiQuery({ name: 'excludeMerges', required: false, enum: ['true', 'false'] })
  getRepositoryMetrics(
    @Param('id') id: string,
    @Query('days') days?: string,
    @Query('branchScope') branchScope?: string,
    @Query('timezone') timezone?: string,
    @Query('excludeMerges') excludeMerges?: string,
  ) {
    const parsedDays =
      days !== undefined && days !== '' ? parseInt(days, 10) : 90;
    const normalizedScope: MetricsBranchScope =
      branchScope === 'all' ? 'all' : 'default';

    return this.repositoryMetricsService.getMetrics({
      repositoryId: id,
      days: Number.isFinite(parsedDays) && parsedDays > 0 ? parsedDays : null,
      branchScope: normalizedScope,
      timezone: timezone?.trim() || undefined,
      excludeMerges: excludeMerges === 'true',
    });
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Remove um repositório do disco e do banco de dados' })
  deleteRepository(@Param('id') id: string) {
    return this.repositoriesService.deleteRepository(id);
  }
}
