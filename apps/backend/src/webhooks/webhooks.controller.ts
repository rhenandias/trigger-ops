import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../auth/public.decorator';
import { WebhooksService } from './webhooks.service';

@ApiTags('Webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Public()
  @Post(':webhookSlug')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Receptor público de webhooks externos (Uptime Kuma, GitHub Actions, etc.)',
  })
  receive(
    @Param('webhookSlug') webhookSlug: string,
    @Body() payload: unknown,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Query() query: Record<string, string | undefined>,
    @Req() req: Request & { rawBody?: Buffer },
  ) {
    return this.webhooksService.handleIncoming({
      webhookSlug,
      payload,
      headers,
      query,
      rawBody: req.rawBody,
      sourceIp: req.ip,
    });
  }
}
