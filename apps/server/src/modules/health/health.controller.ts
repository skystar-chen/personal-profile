import { Controller, Get } from '@nestjs/common';

interface HealthResponse {
  status: 'ok';
  uptime: number;
  timestamp: string;
}

@Controller('api/health')
export class HealthController {
  @Get()
  getHealth(): HealthResponse {
    return {
      status: 'ok',
      uptime: Number(process.uptime().toFixed(3)),
      timestamp: new Date().toISOString(),
    };
  }
}
