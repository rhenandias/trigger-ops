import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { AuthenticatedPrincipal, CurrentUser } from './current-user.decorator';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto, SetupAdminDto } from './dto/setup-admin.dto';
import { Public } from './public.decorator';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Get('setup-status')
  @ApiOperation({ summary: 'Verifica se o sistema precisa criar o administrador inicial' })
  setupStatus() {
    return this.authService.getSetupStatus();
  }

  @Public()
  @Post('setup')
  @ApiOperation({ summary: 'Cria o primeiro usuário administrador (bloqueado após o primeiro uso)' })
  setup(@Body() dto: SetupAdminDto) {
    return this.authService.setupInitialAdmin(dto);
  }

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Autenticar usuário com e-mail e senha (retorna JWT)' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto.email, dto.password);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Retorna os dados do usuário ou API Key autenticada' })
  me(@CurrentUser() user: AuthenticatedPrincipal) {
    return user;
  }

  @Post('change-password')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Permite ao usuário autenticado alterar a própria senha' })
  changePassword(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changeOwnPassword(user.userId, dto);
  }
}
