import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiProvider } from '../database/entities';
import { AgyCliDriver } from './agy-cli.driver';
import { AiProvidersController } from './ai-providers.controller';
import { AiProvidersService } from './ai-providers.service';
import { ClaudeCliDriver } from './claude-cli.driver';
import { CliTerminalService } from './cli-terminal.service';
import { CodexCliDriver } from './codex-cli.driver';

@Module({
  imports: [TypeOrmModule.forFeature([AiProvider])],
  controllers: [AiProvidersController],
  providers: [
    AgyCliDriver,
    ClaudeCliDriver,
    CodexCliDriver,
    CliTerminalService,
    AiProvidersService,
  ],
  exports: [AgyCliDriver, ClaudeCliDriver, CodexCliDriver, AiProvidersService],
})
export class AiProvidersModule {}
