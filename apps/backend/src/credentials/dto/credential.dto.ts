import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CredentialType } from '../../database/entities';

export class CreateCredentialDto {
  @ApiProperty({ example: 'ssh-portainer-prod' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'O slug deve conter apenas letras minúsculas, números e hífens.',
  })
  slug: string;

  @ApiProperty({ example: 'Servidor Portainer Produção' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name: string;

  @ApiProperty({ enum: CredentialType })
  @IsEnum(CredentialType)
  type: CredentialType;

  @ApiPropertyOptional({ example: ['producao', 'infra'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ example: { host: '10.0.0.10', port: '22', username: 'root' } })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @ApiPropertyOptional({ example: { privateKey: '-----BEGIN...' } })
  @IsOptional()
  @IsObject()
  secrets?: Record<string, unknown>;
}

export class UpdateCredentialDto {
  @ApiPropertyOptional({ example: 'ssh-portainer-prod' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'O slug deve conter apenas letras minúsculas, números e hífens.',
  })
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Apenas campos preenchidos serão sobrescritos nos segredos existentes.',
  })
  @IsOptional()
  @IsObject()
  secrets?: Record<string, unknown>;
}
