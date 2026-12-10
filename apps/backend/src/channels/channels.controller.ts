import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { UserRole } from '../database/entities';
import { ChannelsService } from './channels.service';
import { CreateChannelDto, TestChannelDto, UpdateChannelDto } from './dto/channel.dto';

@ApiTags('Notification Channels')
@ApiBearerAuth()
@Controller('channels')
export class ChannelsController {
  constructor(private readonly channelsService: ChannelsService) {}

  @Get('types')
  @ApiOperation({ summary: 'Lista os tipos de canais de notificação suportados e seus schemas' })
  getTypes() {
    return this.channelsService.getSchemas();
  }

  @Get()
  @ApiOperation({ summary: 'Lista todos os canais de notificação cadastrados (sem segredos)' })
  list() {
    return this.channelsService.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhes de um canal de notificação' })
  findOne(@Param('id') id: string) {
    return this.channelsService.findOne(id);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Cadastra novo canal de notificação (Teams, Webhook, etc.)' })
  create(@Body() dto: CreateChannelDto) {
    return this.channelsService.create(dto);
  }

  @Put(':id')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Atualiza um canal de notificação' })
  update(@Param('id') id: string, @Body() dto: UpdateChannelDto) {
    return this.channelsService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Remove (soft delete) um canal de notificação' })
  remove(@Param('id') id: string) {
    return this.channelsService.remove(id);
  }

  @Post(':id/test')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Envia uma mensagem de teste para o canal selecionado' })
  test(@Param('id') id: string, @Body() dto: TestChannelDto) {
    return this.channelsService.testChannel(id, dto?.message);
  }
}
