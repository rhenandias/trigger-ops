import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class UpdateArtifactVisibilityDto {
  @ApiProperty({ description: 'Define se o artefato fica acessível via URL pública' })
  @IsBoolean()
  isPublic: boolean;
}

export class CreateManualArtifactDto {
  @ApiProperty({ description: 'ID da execução à qual o artefato será vinculado' })
  @IsUUID('4')
  executionId: string;

  @ApiPropertyOptional({ description: 'Título opcional do artefato' })
  @IsOptional()
  @IsString()
  @MaxLength(240)
  title?: string;

  @ApiPropertyOptional({ description: 'Nome opcional do arquivo (.md)' })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  filename?: string;

  @ApiPropertyOptional({ description: 'Resumo opcional do artefato' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @ApiPropertyOptional({
    description: 'Conteúdo Markdown opcional (se omitido, utiliza aiResponse da execução)',
  })
  @IsOptional()
  @IsString()
  content?: string;

  @ApiProperty({ description: 'Define se o artefato já nasce com visibilidade pública' })
  @IsBoolean()
  isPublic: boolean;
}
