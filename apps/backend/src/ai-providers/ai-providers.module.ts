import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CryptoModule } from '../crypto/crypto.module';
import { AiProvider } from '../database/entities';
import { AgyCliDriver } from './agy-cli.driver';
import { AiProvidersController } from './ai-providers.controller';
import { AiProvidersService } from './ai-providers.service';
import { ClaudeApiDriver } from './claude-api.driver';
import { ClaudeCliDriver } from './claude-cli.driver';
import { CliTerminalService } from './cli-terminal.service';
import { CodexCliDriver } from './codex-cli.driver';
import { DeepSeekApiDriver } from './deepseek-api.driver';
import { GeminiApiDriver } from './gemini-api.driver';
import { OpenAiApiDriver } from './openai-api.driver';

@Module({
  imports: [TypeOrmModule.forFeature([AiProvider]), CryptoModule],
  controllers: [AiProvidersController],
  providers: [
    AgyCliDriver,
    ClaudeCliDriver,
    CodexCliDriver,
    GeminiApiDriver,
    ClaudeApiDriver,
    OpenAiApiDriver,
    DeepSeekApiDriver,
    CliTerminalService,
    AiProvidersService,
  ],
  exports: [
    AgyCliDriver,
    ClaudeCliDriver,
    CodexCliDriver,
    GeminiApiDriver,
    ClaudeApiDriver,
    OpenAiApiDriver,
    DeepSeekApiDriver,
    AiProvidersService,
  ],
})
export class AiProvidersModule {}
