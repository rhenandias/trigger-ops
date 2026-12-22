import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import {
  buildPaginatedResult,
  normalizePagination,
} from '../common/pagination.util';
import { User, UserRole } from '../database/entities';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
  ) {}

  private sanitize(user: User) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  async list(filters?: {
    search?: string;
    page?: number | string;
    perPage?: number | string;
  }) {
    const { page, perPage, offset } = normalizePagination({
      page: filters?.page,
      perPage: filters?.perPage,
    });

    const qb = this.usersRepo
      .createQueryBuilder('u')
      .orderBy('u.createdAt', 'DESC');

    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(
        `(LOWER(u.name) LIKE :q OR LOWER(u.email) LIKE :q OR LOWER(CAST(u.role AS text)) LIKE :q)`,
        { q },
      );
    }

    let effectivePage = page;
    let [users, total] = await qb.skip(offset).take(perPage).getManyAndCount();
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    if (users.length === 0 && total > 0 && page > totalPages) {
      effectivePage = totalPages;
      users = await qb
        .skip((effectivePage - 1) * perPage)
        .take(perPage)
        .getMany();
    }

    return buildPaginatedResult(
      users.map((u) => this.sanitize(u)),
      total,
      effectivePage,
      perPage,
    );
  }

  async create(dto: CreateUserDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.usersRepo.findOne({ where: { email: normalizedEmail } });
    if (existing) {
      throw new ConflictException('Já existe um usuário cadastrado com este e-mail.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const entity = this.usersRepo.create({
      name: dto.name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: dto.role ?? UserRole.OPERATOR,
      isActive: true,
    });

    const saved = await this.usersRepo.save(entity);
    return this.sanitize(saved);
  }

  async update(actorUserId: string, id: string, dto: UpdateUserDto) {
    const user = await this.usersRepo.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    const isDemotingOrDeactivatingAdmin =
      user.role === UserRole.ADMIN &&
      user.isActive &&
      ((dto.role !== undefined && dto.role !== UserRole.ADMIN) || dto.isActive === false);

    if (isDemotingOrDeactivatingAdmin) {
      const activeAdmins = await this.usersRepo.count({
        where: { role: UserRole.ADMIN, isActive: true },
      });
      if (activeAdmins <= 1) {
        throw new BadRequestException(
          'Não é possível desativar ou rebaixar o único administrador ativo do sistema.',
        );
      }
    }

    if (id === actorUserId && dto.isActive === false) {
      throw new BadRequestException('Você não pode desativar a própria conta.');
    }

    if (dto.name !== undefined) user.name = dto.name.trim();
    if (dto.role !== undefined) user.role = dto.role;
    if (dto.isActive !== undefined) user.isActive = dto.isActive;
    if (dto.password !== undefined) {
      user.passwordHash = await bcrypt.hash(dto.password, 10);
    }

    const saved = await this.usersRepo.save(user);
    return this.sanitize(saved);
  }

  async remove(actorUserId: string, id: string) {
    if (id === actorUserId) {
      throw new BadRequestException('Você não pode remover a própria conta.');
    }

    const user = await this.usersRepo.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    if (user.role === UserRole.ADMIN && user.isActive) {
      const activeAdmins = await this.usersRepo.count({
        where: { role: UserRole.ADMIN, isActive: true },
      });
      if (activeAdmins <= 1) {
        throw new BadRequestException(
          'Não é possível remover o único administrador ativo do sistema.',
        );
      }
    }

    await this.usersRepo.remove(user);
    return { deleted: true, id };
  }
}
