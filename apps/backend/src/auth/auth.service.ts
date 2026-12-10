import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { AiProvider, AiProviderDriver, User, UserRole } from '../database/entities';
import { ChangePasswordDto, SetupAdminDto } from './dto/setup-admin.dto';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
    @InjectRepository(AiProvider)
    private readonly providersRepo: Repository<AiProvider>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.seedInitialAdminIfConfigured();
    await this.seedDefaultAiProvider();
  }

  private async seedInitialAdminIfConfigured(): Promise<void> {
    const count = await this.usersRepo.count();
    if (count > 0) {
      return;
    }

    const email = this.configService.get<string>('INITIAL_ADMIN_EMAIL', '').trim();
    const password = this.configService.get<string>('INITIAL_ADMIN_PASSWORD', '').trim();
    const name = this.configService.get<string>('INITIAL_ADMIN_NAME', 'Administrador').trim();

    if (!email || !password) {
      this.logger.log(
        'Nenhum usuário cadastrado. O setup inicial estará disponível na primeira entrada em /setup.',
      );
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const admin = this.usersRepo.create({
      email: email.toLowerCase(),
      name: name || 'Administrador',
      passwordHash,
      role: UserRole.ADMIN,
      isActive: true,
    });
    await this.usersRepo.save(admin);
    this.logger.log(`Usuário administrador inicial criado via .env: ${admin.email}`);
  }

  private async seedDefaultAiProvider(): Promise<void> {
    const defaults = [
      {
        slug: 'agy',
        name: 'Antigravity CLI (agy)',
        driver: AiProviderDriver.AGY_CLI,
        defaultModel: 'gemini-4-neon-medium',
        availableModels: [
          'gemini-4-neon-medium',
          'gemini-4-neon-high',
          'gemini-4-neon-low',
          'gemini-4-carbon-medium',
        ],
        settings: {
          effort: 'medium',
          defaultTimeoutSec: 300,
          sandbox: false,
          permissionsAllow: [],
          permissionsDeny: [],
        },
      },
      {
        slug: 'claude',
        name: 'Claude Code (claude)',
        driver: AiProviderDriver.CLAUDE_CLI,
        defaultModel: 'default',
        availableModels: ['default', 'opus', 'fable', 'sonnet', 'haiku'],
        settings: {
          effort: 'medium',
          defaultTimeoutSec: 300,
        },
      },
      {
        slug: 'codex',
        name: 'OpenAI Codex (codex)',
        driver: AiProviderDriver.CODEX_CLI,
        defaultModel: 'gpt-5.4',
        availableModels: ['gpt-5.4', 'gpt-5.3-codex', 'o3'],
        settings: {
          effort: 'medium',
          defaultTimeoutSec: 300,
        },
      },
    ];

    for (const def of defaults) {
      const existing = await this.providersRepo.findOne({ where: { slug: def.slug } });
      if (existing) continue;
      await this.providersRepo.save(
        this.providersRepo.create({
          ...def,
          isEnabled: true,
        }),
      );
      this.logger.log(`Provedor de IA inicializado: ${def.slug}`);
    }
  }

  async getSetupStatus() {
    const count = await this.usersRepo.count();
    return { needsSetup: count === 0 };
  }

  async setupInitialAdmin(dto: SetupAdminDto) {
    const count = await this.usersRepo.count();
    if (count > 0) {
      throw new ConflictException('O setup inicial já foi concluído.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const admin = this.usersRepo.create({
      name: dto.name.trim(),
      email: dto.email.trim().toLowerCase(),
      passwordHash,
      role: UserRole.ADMIN,
      isActive: true,
    });
    const saved = await this.usersRepo.save(admin);
    this.logger.log(`Administrador inicial criado via /setup: ${saved.email}`);

    return this.buildAuthResponse(saved);
  }

  async login(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.usersRepo.findOne({ where: { email: normalizedEmail } });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Credenciais inválidas.');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Credenciais inválidas.');
    }

    return this.buildAuthResponse(user);
  }

  async changeOwnPassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.usersRepo.findOne({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado.');
    }

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new BadRequestException('A senha atual está incorreta.');
    }

    user.passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.usersRepo.save(user);
    return { updated: true };
  }

  private async buildAuthResponse(user: User) {
    const payload = {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(payload);
    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    };
  }
}
