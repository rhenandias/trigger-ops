import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { CredentialType, UserRole } from '../database/entities';
import { CredentialsService } from './credentials.service';
import { CreateCredentialDto, UpdateCredentialDto } from './dto/credential.dto';

@ApiTags('Credentials Hub')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('credentials')
export class CredentialsController {
  constructor(private readonly credentialsService: CredentialsService) {}

  @Get('types')
  @ApiOperation({ summary: 'Retorna os schemas suportados pelo Hub de Credenciais' })
  getTypes() {
    return this.credentialsService.getSchemas();
  }

  @Get()
  @ApiQuery({ name: 'type', enum: CredentialType, required: false })
  @ApiQuery({ name: 'testStatus', enum: ['OK', 'ERROR', 'UNTESTED'], required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'perPage', required: false, type: Number })
  @ApiOperation({ summary: 'Lista credenciais cadastradas (sem segredos) com paginação' })
  list(
    @Query('type') type?: CredentialType,
    @Query('testStatus') testStatus?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('perPage') perPage?: string,
  ) {
    return this.credentialsService.list({
      type,
      testStatus,
      search,
      page,
      perPage,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtém detalhes públicos de uma credencial' })
  findOne(@Param('id') id: string) {
    return this.credentialsService.findOne(id);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Cadastra nova credencial criptografada no Hub' })
  create(@Body() dto: CreateCredentialDto) {
    return this.credentialsService.create(dto);
  }

  @Put(':id')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Atualiza metadados ou rotaciona segredos de uma credencial' })
  update(@Param('id') id: string, @Body() dto: UpdateCredentialDto) {
    return this.credentialsService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Remove (soft delete) uma credencial do Hub' })
  remove(@Param('id') id: string) {
    return this.credentialsService.remove(id);
  }

  @Post(':id/test')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Executa teste real de conectividade da credencial' })
  test(@Param('id') id: string) {
    return this.credentialsService.testConnection(id);
  }
}
