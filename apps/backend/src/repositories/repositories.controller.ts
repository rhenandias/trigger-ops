import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { UserRole } from '../database/entities';
import {
  AddRepositoriesDto,
  CreateGitProviderDto,
  DiscoverGitProviderDto,
  UpdateGitProviderDto,
} from './dto/repositories.dto';
import { RepositoriesService } from './repositories.service';

@ApiTags('Code Repositories')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('repositories')
export class RepositoriesController {
  constructor(private readonly repositoriesService: RepositoriesService) {}

  @Get('provider-types')
  @ApiOperation({ summary: 'Lista tipos de provedores Git suportados' })
  listProviderTypes() {
    return this.repositoriesService.listProviderTypes();
  }

  @Get('providers')
  @ApiOperation({ summary: 'Lista provedores Git conectados (sem segredos)' })
  listProviders() {
    return this.repositoriesService.listProviders();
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
  @ApiOperation({ summary: 'Lista repositórios de código clonados localmente' })
  listRepositories() {
    return this.repositoriesService.listRepositories();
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

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Remove um repositório do disco e do banco de dados' })
  deleteRepository(@Param('id') id: string) {
    return this.repositoriesService.deleteRepository(id);
  }
}
