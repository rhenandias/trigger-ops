import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { AuthenticatedPrincipal, CurrentUser } from '../auth/current-user.decorator';
import { ApiKeysService } from './api-keys.service';
import { CreateApiKeyDto } from './dto/create-api-key.dto';

@ApiTags('API Keys')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('api-keys')
export class ApiKeysController {
  constructor(private readonly apiKeysService: ApiKeysService) {}

  @Get()
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'perPage', required: false, type: Number })
  @ApiOperation({ summary: 'Listar API Keys do usuário autenticado com paginação' })
  list(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('perPage') perPage?: string,
  ) {
    return this.apiKeysService.listByUser(user.userId, { search, page, perPage });
  }

  @Post()
  @ApiOperation({ summary: 'Criar nova API Key (segredo exibido apenas na criação)' })
  create(@CurrentUser() user: AuthenticatedPrincipal, @Body() dto: CreateApiKeyDto) {
    return this.apiKeysService.create(user.userId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Revogar uma API Key existente' })
  revoke(@CurrentUser() user: AuthenticatedPrincipal, @Param('id') id: string) {
    return this.apiKeysService.revoke(user.userId, id);
  }
}
