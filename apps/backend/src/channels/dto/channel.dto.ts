import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { NotificationChannelType } from '../../database/entities';

export class CreateChannelDto {
  @ApiProperty({ example: 'teams-notificacoes-ops' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'O slug deve conter apenas letras minúsculas, números e hífens.',
  })
  slug: string;

  @ApiProperty({ example: 'Teams — Notificações Ops' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name: string;

  @ApiProperty({ enum: NotificationChannelType })
  @IsEnum(NotificationChannelType)
  type: NotificationChannelType;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @ApiPropertyOptional({ description: 'Campos sensíveis (ex: webhookUrl, headersJson)' })
  @IsOptional()
  @IsObject()
  secrets?: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'Configurações públicas de template/modo' })
  @IsOptional()
  @IsObject()
  templateConfig?: Record<string, unknown>;
}

export class UpdateChannelDto {
  @ApiPropertyOptional({ example: 'teams-notificacoes-ops' })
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
  @IsBoolean()
  isEnabled?: boolean;

  @ApiPropertyOptional({ description: 'Apenas campos preenchidos sobrescrevem os segredos atuais.' })
  @IsOptional()
  @IsObject()
  secrets?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  templateConfig?: Record<string, unknown>;
}

export class TestChannelDto {
  @ApiPropertyOptional({ example: 'Mensagem de teste enviada pelo Trigger Ops.' })
  @IsOptional()
  @IsString()
  message?: string;
}
