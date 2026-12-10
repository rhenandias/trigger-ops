import { ChildProcess } from 'child_process';

export interface AiExecutionRequest {
  prompt: string;
  model?: string | null;
  workingDir: string;
  env: Record<string, string>;
  timeoutSec: number;
  settings?: Record<string, unknown>;
  onLogLine: (line: string) => void;
  onSpawn?: (child: ChildProcess) => void;
}

export interface AiExecutionResult {
  status: 'SUCCESS' | 'ERROR' | 'TIMEOUT' | 'CANCELED';
  responseText: string;
  structuredOutput?: Record<string, unknown>;
  tokenUsage?: Record<string, unknown>;
  exitCode: number;
}

export interface AiModelEffortInfo {
  effort: string;
  description?: string;
}

export interface AiModelInfo {
  slug: string;
  displayName: string;
  description?: string;
  defaultEffort?: string;
  supportedEfforts?: AiModelEffortInfo[];
}

export interface AiProviderStatus {
  installed: boolean;
  authenticated: boolean;
  binaryPath?: string | null;
  version?: string;
  details: string;
}

export interface CliCommandSpec {
  command: string;
  args: string[];
  env?: Record<string, string>;
  description: string;
}

export interface IAiProviderDriver {
  getStatus(): Promise<AiProviderStatus>;
  listModels(): Promise<string[]>;
  listModelInfos?(): Promise<AiModelInfo[]>;
  execute(req: AiExecutionRequest): Promise<AiExecutionResult>;
  getInstallSpec?(isUpdate: boolean): CliCommandSpec;
  getLoginSpec?(): CliCommandSpec;
  logout?(): Promise<void>;
}
