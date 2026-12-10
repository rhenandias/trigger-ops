import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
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
  @ApiOperation({ summary: 'Listar API Keys do usuário autenticado' })
  list(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.apiKeysService.listByUser(user.userId);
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
