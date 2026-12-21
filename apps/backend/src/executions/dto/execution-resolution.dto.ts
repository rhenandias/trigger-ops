import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsUUID } from 'class-validator';

export class UpdateExecutionResolutionDto {
  @ApiProperty({
    description: 'Define se a execução está resolvida (true) ou em aberto (false)',
    example: true,
  })
  @IsBoolean()
  isResolved: boolean;
}

export class BulkExecutionIdsDto {
  @ApiProperty({
    type: [String],
    description: 'Lista de IDs das execuções selecionadas',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  ids: string[];
}

export class BulkExecutionResolutionDto extends BulkExecutionIdsDto {
  @ApiProperty({
    description: 'Define se as execuções selecionadas devem ser marcadas como resolvidas (true) ou em aberto (false)',
    example: true,
  })
  @IsBoolean()
  isResolved: boolean;
}
