import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { GitProviderType } from '../../database/entities';

export class DiscoverGitProviderDto {
  @ApiProperty({ enum: GitProviderType, default: GitProviderType.GITHUB_APP })
  @IsEnum(GitProviderType)
  providerType: GitProviderType;

  @ApiProperty({ example: { appId: '123456' } })
  @IsObject()
  config: Record<string, unknown>;

  @ApiProperty({ example: { privateKey: '-----BEGIN RSA PRIVATE KEY-----\n...' } })
  @IsObject()
  secrets: Record<string, unknown>;
}

export class CreateGitProviderDto {
  @ApiProperty({ enum: GitProviderType, default: GitProviderType.GITHUB_APP })
  @IsEnum(GitProviderType)
  providerType: GitProviderType;

  @ApiProperty({ example: 'GitHub — Minha Organização' })
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  name: string;

  @ApiPropertyOptional({ example: 'minha-org' })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  accountLogin?: string;

  @ApiPropertyOptional({ example: 'Organization' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  accountType?: string;

  @ApiProperty({ example: { appId: '123456', installationId: '789012' } })
  @IsObject()
  config: Record<string, unknown>;

  @ApiProperty({ example: { privateKey: '-----BEGIN RSA PRIVATE KEY-----\n...' } })
  @IsObject()
  secrets: Record<string, unknown>;
}

export class UpdateGitProviderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(180)
  accountLogin?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  accountType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'Envie apenas se desejar rotacionar os segredos' })
  @IsOptional()
  @IsObject()
  secrets?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AddRepositoriesDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  gitProviderId: string;

  @ApiProperty({ type: [String], description: 'IDs externos dos repositórios selecionados' })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  externalIds: string[];
}
