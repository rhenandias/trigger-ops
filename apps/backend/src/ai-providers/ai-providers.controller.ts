import { Body, Controller, Delete, Get, MessageEvent, Param, Post, Put, Query, Sse } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { AuthenticatedPrincipal, CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { UserRole } from '../database/entities';
import { AiProvidersService } from './ai-providers.service';
import { CliTerminalService } from './cli-terminal.service';
import {
  CliTerminalInputDto,
  CliTerminalResizeDto,
  CreateApiAiProviderDto,
  StartCliTerminalDto,
  TestAiProviderDto,
  UpdateAiProviderDto,
} from './dto/update-ai-provider.dto';

@ApiTags('AI Providers')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('ai-providers')
export class AiProvidersController {
  constructor(
    private readonly aiProvidersService: AiProvidersService,
    private readonly cliTerminalService: CliTerminalService,
  ) {}

  @Get()
  @ApiQuery({ name: 'connectionType', enum: ['CLI', 'API'], required: false })
  @ApiQuery({
    name: 'authStatus',
    enum: ['AUTHENTICATED', 'UNAUTHENTICATED', 'NOT_INSTALLED'],
    required: false,
  })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'perPage', required: false, type: Number })
  @ApiOperation({ summary: 'Lista provedores de IA com status de instalação, autenticação e paginação' })
  list(
    @Query('connectionType') connectionType?: 'CLI' | 'API',
    @Query('authStatus') authStatus?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('perPage') perPage?: string,
  ) {
    return this.aiProvidersService.list({
      connectionType,
      authStatus,
      search,
      page,
      perPage,
    });
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Cadastra um novo conector de provedor de IA via chave de API (ADMIN)' })
  create(@Body() dto: CreateApiAiProviderDto) {
    return this.aiProvidersService.createApiProvider(dto);
  }

  @Delete(':slug')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Remove um conector de provedor de IA via API (ADMIN)' })
  remove(@Param('slug') slug: string) {
    return this.aiProvidersService.removeApiProvider(slug);
  }

  @Post('scan')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Verifica binários de IA instalados no ambiente e atualiza catálogo de modelos' })
  scan() {
    return this.aiProvidersService.scanAll();
  }

  @Get(':slug/status')
  @ApiOperation({ summary: 'Verifica instalação, autenticação e cota do provedor' })
  status(@Param('slug') slug: string) {
    return this.aiProvidersService.getStatus(slug);
  }

  @Get(':slug/models')
  @ApiOperation({ summary: 'Descobre e lista os modelos disponíveis para o provedor' })
  models(@Param('slug') slug: string) {
    return this.aiProvidersService.discoverModels(slug);
  }

  @Put(':slug')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Atualiza modelo padrão, permissões e configurações do provedor (ADMIN)' })
  update(@Param('slug') slug: string, @Body() dto: UpdateAiProviderDto) {
    return this.aiProvidersService.update(slug, dto);
  }

  @Post(':slug/test')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Executa um prompt curto de teste para validar o agente/modelo' })
  test(@Param('slug') slug: string, @Body() dto: TestAiProviderDto) {
    return this.aiProvidersService.testPrompt(slug, dto);
  }

  @Post(':slug/logout')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Desconecta a conta autenticada do CLI do provedor no ambiente (ADMIN)' })
  logout(@Param('slug') slug: string) {
    return this.aiProvidersService.logoutProvider(slug);
  }

  @Post(':slug/terminal')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Inicia uma sessão PTY restrita para instalar, atualizar ou autenticar o CLI (ADMIN)',
  })
  startTerminal(
    @Param('slug') slug: string,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: StartCliTerminalDto,
  ) {
    return this.aiProvidersService.startTerminalSession(slug, user.userId, dto);
  }

  @Sse(':slug/terminal/:sessionId/stream')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Stream SSE de saída em tempo real da sessão PTY do CLI (ADMIN)' })
  streamTerminal(
    @Param('slug') slug: string,
    @Param('sessionId') sessionId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ): Observable<MessageEvent> {
    return this.cliTerminalService.createStream(slug, sessionId, user.userId);
  }

  @Post(':slug/terminal/:sessionId/input')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Envia entrada de teclado/código para a sessão PTY do CLI (ADMIN)' })
  sendTerminalInput(
    @Param('slug') slug: string,
    @Param('sessionId') sessionId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: CliTerminalInputDto,
  ) {
    return this.cliTerminalService.sendInput(slug, sessionId, user.userId, dto.data);
  }

  @Post(':slug/terminal/:sessionId/resize')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Redimensiona colunas e linhas da sessão PTY do CLI (ADMIN)' })
  resizeTerminal(
    @Param('slug') slug: string,
    @Param('sessionId') sessionId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: CliTerminalResizeDto,
  ) {
    return this.cliTerminalService.resize(slug, sessionId, user.userId, dto.cols, dto.rows);
  }

  @Delete(':slug/terminal/:sessionId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Encerra imediatamente uma sessão PTY do CLI (ADMIN)' })
  closeTerminal(
    @Param('slug') slug: string,
    @Param('sessionId') sessionId: string,
    @CurrentUser() user: AuthenticatedPrincipal,
  ) {
    return this.cliTerminalService.closeSession(slug, sessionId, user.userId);
  }
}
