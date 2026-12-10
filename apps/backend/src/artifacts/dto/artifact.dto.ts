import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class UpdateArtifactVisibilityDto {
  @ApiProperty({ description: 'Define se o artefato fica acessível via URL pública' })
  @IsBoolean()
  isPublic: boolean;
}
