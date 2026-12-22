import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import {
  buildPaginatedResult,
  normalizePagination,
} from '../common/pagination.util';
import { CryptoService } from '../crypto/crypto.service';
import { ApiKey } from '../database/entities';
import { CreateApiKeyDto } from './dto/create-api-key.dto';

@Injectable()
export class ApiKeysService {
  constructor(
    @InjectRepository(ApiKey)
    private readonly apiKeysRepo: Repository<ApiKey>,
    private readonly cryptoService: CryptoService,
  ) {}

  async listByUser(
    userId: string,
    filters?: {
      search?: string;
      page?: number | string;
      perPage?: number | string;
    },
  ) {
    const { page, perPage, offset } = normalizePagination({
      page: filters?.page,
      perPage: filters?.perPage,
    });

    const qb = this.apiKeysRepo
      .createQueryBuilder('ak')
      .where('ak.userId = :userId', { userId })
      .orderBy('ak.createdAt', 'DESC');

    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(`(LOWER(ak.name) LIKE :q OR LOWER(ak.keyPrefix) LIKE :q)`, { q });
    }

    let effectivePage = page;
    let [keys, total] = await qb.skip(offset).take(perPage).getManyAndCount();
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    if (keys.length === 0 && total > 0 && page > totalPages) {
      effectivePage = totalPages;
      keys = await qb
        .skip((effectivePage - 1) * perPage)
        .take(perPage)
        .getMany();
    }

    return buildPaginatedResult(
      keys.map((k) => ({
        id: k.id,
        name: k.name,
        keyPrefix: k.keyPrefix,
        scopes: k.scopes,
        lastUsedAt: k.lastUsedAt,
        expiresAt: k.expiresAt,
        createdAt: k.createdAt,
      })),
      total,
      effectivePage,
      perPage,
    );
  }

  async create(userId: string, dto: CreateApiKeyDto) {
    const rawSecret = `trg_live_${randomBytes(24).toString('hex')}`;
    const keyPrefix = rawSecret.slice(0, 17);
    const keyHash = this.cryptoService.sha256(rawSecret);

    const entity = this.apiKeysRepo.create({
      userId,
      name: dto.name.trim(),
      keyPrefix,
      keyHash,
      scopes: dto.scopes?.length ? dto.scopes : ['*'],
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
    });

    const saved = await this.apiKeysRepo.save(entity);
    return {
      id: saved.id,
      name: saved.name,
      keyPrefix: saved.keyPrefix,
      scopes: saved.scopes,
      expiresAt: saved.expiresAt,
      createdAt: saved.createdAt,
      plainTextKey: rawSecret,
    };
  }

  async revoke(userId: string, id: string) {
    const existing = await this.apiKeysRepo.findOne({ where: { id, userId } });
    if (!existing) {
      throw new NotFoundException('API Key não encontrada.');
    }
    await this.apiKeysRepo.remove(existing);
    return { deleted: true, id };
  }
}
