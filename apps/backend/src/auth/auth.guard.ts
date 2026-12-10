import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CryptoService } from '../crypto/crypto.service';
import { ApiKey, User } from '../database/entities';
import { AuthenticatedPrincipal } from './current-user.decorator';
import { IS_PUBLIC_KEY } from './public.decorator';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly cryptoService: CryptoService,
    @InjectRepository(ApiKey)
    private readonly apiKeysRepo: Repository<ApiKey>,
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const apiKeyHeader = request.headers['x-api-key'] as string | undefined;
    const authHeader = request.headers['authorization'] as string | undefined;
    const queryToken =
      typeof request.query?.token === 'string' ? request.query.token : undefined;

    let rawToken: string | undefined;
    if (apiKeyHeader) {
      rawToken = apiKeyHeader.trim();
    } else if (authHeader?.startsWith('Bearer ')) {
      rawToken = authHeader.slice(7).trim();
    } else if (queryToken) {
      rawToken = queryToken.trim();
    }

    if (!rawToken) {
      throw new UnauthorizedException('Token de autenticação ou API Key não informado.');
    }

    // Autenticação via API Key (agentes de IA / integrações)
    if (rawToken.startsWith('trg_live_')) {
      const hash = this.cryptoService.sha256(rawToken);
      const apiKey = await this.apiKeysRepo.findOne({
        where: { keyHash: hash },
        relations: ['user'],
      });

      if (!apiKey || !apiKey.user || !apiKey.user.isActive) {
        throw new UnauthorizedException('API Key inválida ou revogada.');
      }

      if (apiKey.expiresAt && apiKey.expiresAt.getTime() < Date.now()) {
        throw new UnauthorizedException('API Key expirada.');
      }

      // Atualiza lastUsedAt sem bloquear a requisição
      this.apiKeysRepo.update(apiKey.id, { lastUsedAt: new Date() }).catch(() => undefined);

      const principal: AuthenticatedPrincipal = {
        userId: apiKey.user.id,
        email: apiKey.user.email,
        name: apiKey.user.name,
        role: apiKey.user.role,
        authType: 'api_key',
        apiKeyId: apiKey.id,
        scopes: apiKey.scopes,
      };
      request.user = principal;
      return true;
    }

    // Autenticação via JWT (interface web)
    try {
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        email: string;
        name: string;
        role: string;
      }>(rawToken);

      const user = await this.usersRepo.findOne({ where: { id: payload.sub } });
      if (!user || !user.isActive) {
        throw new UnauthorizedException('Usuário inativo ou não encontrado.');
      }

      const principal: AuthenticatedPrincipal = {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        authType: 'jwt',
      };
      request.user = principal;
      return true;
    } catch {
      throw new UnauthorizedException('Token JWT inválido ou expirado.');
    }
  }
}
