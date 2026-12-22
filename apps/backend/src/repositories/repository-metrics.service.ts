import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { execFile } from 'child_process';
import { access } from 'fs/promises';
import * as path from 'path';
import { Repository } from 'typeorm';
import { promisify } from 'util';
import { CodeRepository, CodeRepositoryStatus } from '../database/entities';
import { GitRunnerService } from './git-runner.service';

const execFileAsync = promisify(execFile);

export type MetricsBranchScope = 'default' | 'all';
export type MetricsTimelineGranularity = 'day' | 'week' | 'month';

export interface RepositoryMetricsQuery {
  repositoryId?: string;
  days?: number | null;
  branchScope?: MetricsBranchScope;
  timezone?: string;
  excludeMerges?: boolean;
}

export interface RepositoryTimelinePoint {
  date: string;
  label: string;
  commits: number;
  regularCommits: number;
  mergeCommits: number;
  insertions: number;
  deletions: number;
  authorsCount: number;
}

export interface RepositoryHourBucket {
  hour: number;
  label: string;
  commits: number;
  insertions: number;
  deletions: number;
}

export interface RepositoryWeekdayBucket {
  day: number;
  shortLabel: string;
  fullLabel: string;
  isWeekend: boolean;
  commits: number;
  insertions: number;
  deletions: number;
}

export interface RepositoryPunchcardCell {
  day: number;
  hour: number;
  commits: number;
}

export interface RepositoryAuthorMetric {
  name: string;
  email: string;
  commits: number;
  regularCommits: number;
  mergeCommits: number;
  sharePct: number;
  insertions: number;
  deletions: number;
  netLines: number;
  filesTouched: number;
  activeDays: number;
  repositoriesCount: number;
  firstCommitAt: string;
  lastCommitAt: string;
}

export interface RepositoryOpenBranchMetric {
  repositoryId: string;
  repositoryName: string;
  defaultBranch: string;
  name: string;
  shortSha: string;
  lastCommitAt: string;
  ageDays: number;
  isStale: boolean;
  isMerged: boolean;
  aheadCount: number | null;
  behindCount: number | null;
  authorName: string;
  authorEmail: string;
  subject: string;
  branchUrl: string | null;
}

export interface RepositoryBreakdownMetric {
  repositoryId: string;
  fullName: string;
  defaultBranch: string;
  language: string | null;
  lastSyncedAt: string | null;
  commits: number;
  mergeCommits: number;
  activeAuthors: number;
  insertions: number;
  deletions: number;
  openBranchesCount: number;
  staleBranchesCount: number;
  unmergedBranchesCount: number;
}

export interface RepositoryHotFileMetric {
  repositoryId: string;
  repositoryName: string;
  path: string;
  commits: number;
  insertions: number;
  deletions: number;
  churn: number;
}

export interface RepositoryRecentCommitMetric {
  repositoryId: string;
  repositoryName: string;
  sha: string;
  shortSha: string;
  authorName: string;
  authorEmail: string;
  authoredAt: string;
  committedAt: string;
  isMerge: boolean;
  subject: string;
  insertions: number;
  deletions: number;
  filesChanged: number;
  commitUrl: string | null;
}

export interface RepositoryCodeReviewMetrics {
  totalPullRequests: number;
  mergeCommitPrs: number;
  squashPrs: number;
  promotionMergesSkipped: number;
  activeReviewDays: number;
  prsPerActiveReviewDay: number;
  avgReviewInsertions: number;
  avgReviewDeletions: number;
  avgReviewLines: number;
  medianReviewLines: number;
  p90ReviewLines: number;
  avgReviewFiles: number;
  avgRawInsertions: number;
  avgRawDeletions: number;
  avgRawLines: number;
  generatedNoisePct: number;
  sizeDistribution: {
    smallCount: number;
    mediumCount: number;
    largeCount: number;
    xlargeCount: number;
  };
  topReviewers: Array<{
    name: string;
    mergedCount: number;
    sharePct: number;
  }>;
}

export interface RepositoryCalendarDay {
  date: string;
  weekday: number;
  commits: number;
  insertions: number;
  deletions: number;
  authorsCount: number;
}

export interface RepositoryActivityCalendar {
  startDate: string;
  endDate: string;
  totalDays: number;
  activeDays: number;
  maxDailyCommits: number;
  longestStreakDays: number;
  currentStreakDays: number;
  cappedToYear: boolean;
  days: RepositoryCalendarDay[];
}

export interface RepositoryMetricsResponse {
  scope: {
    repositoryId: string | null;
    days: number | null;
    since: string | null;
    branchScope: MetricsBranchScope;
    timezone: string;
    excludeMerges: boolean;
    analyzedRepositoriesCount: number;
    totalReadyRepositoriesCount: number;
    truncatedHistory: boolean;
    generatedAt: string;
    repositories: Array<{
      id: string;
      fullName: string;
      defaultBranch: string;
      language: string | null;
      status: CodeRepositoryStatus;
      lastSyncedAt: string | null;
    }>;
  };
  summary: {
    totalCommits: number;
    regularCommits: number;
    mergeCommits: number;
    observedMergeCommits: number;
    activeAuthors: number;
    activeDays: number;
    avgCommitsPerActiveDay: number;
    insertions: number;
    deletions: number;
    netLines: number;
    filesChanged: number;
    openBranchesCount: number;
    activeBranchesCount: number;
    staleBranchesCount: number;
    unmergedBranchesCount: number;
    mergedBranchesCount: number;
    weekendCommitsCount: number;
    weekendCommitsPct: number;
    businessHoursCommitsCount: number;
    businessHoursCommitsPct: number;
    peakHour: { hour: number; label: string; commits: number } | null;
    peakWeekday: { day: number; label: string; commits: number } | null;
  };
  timeline: {
    granularity: MetricsTimelineGranularity;
    points: RepositoryTimelinePoint[];
  };
  byHour: RepositoryHourBucket[];
  byWeekday: RepositoryWeekdayBucket[];
  punchcard: {
    maxCellCommits: number;
    cells: RepositoryPunchcardCell[];
  };
  authors: RepositoryAuthorMetric[];
  openBranches: RepositoryOpenBranchMetric[];
  repositoryBreakdown: RepositoryBreakdownMetric[];
  hotFiles: RepositoryHotFileMetric[];
  recentCommits: RepositoryRecentCommitMetric[];
  codeReview: RepositoryCodeReviewMetrics;
  activityCalendar: RepositoryActivityCalendar;
}

interface ParsedPullRequestStat {
  repositoryId: string;
  prKey: string;
  kind: 'merge' | 'squash';
  reviewerName: string;
  committedAt: Date;
  rawInsertions: number;
  rawDeletions: number;
  rawFiles: number;
  reviewInsertions: number;
  reviewDeletions: number;
  reviewFiles: number;
}

interface ParsedGitCommit {
  repositoryId: string;
  repositoryName: string;
  webUrl: string | null;
  sha: string;
  shortSha: string;
  authorName: string;
  authorEmail: string;
  authorDate: Date;
  committerDate: Date;
  isMerge: boolean;
  subject: string;
  insertions: number;
  deletions: number;
  files: Array<{ path: string; insertions: number; deletions: number }>;
}

interface LocalDateParts {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  weekday: number;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const WEEKDAY_LABELS: Array<{ day: number; shortLabel: string; fullLabel: string; isWeekend: boolean }> = [
  { day: 0, shortLabel: 'Dom', fullLabel: 'Domingo', isWeekend: true },
  { day: 1, shortLabel: 'Seg', fullLabel: 'Segunda-feira', isWeekend: false },
  { day: 2, shortLabel: 'Ter', fullLabel: 'Terça-feira', isWeekend: false },
  { day: 3, shortLabel: 'Qua', fullLabel: 'Quarta-feira', isWeekend: false },
  { day: 4, shortLabel: 'Qui', fullLabel: 'Quinta-feira', isWeekend: false },
  { day: 5, shortLabel: 'Sex', fullLabel: 'Sexta-feira', isWeekend: false },
  { day: 6, shortLabel: 'Sáb', fullLabel: 'Sábado', isWeekend: true },
];

const SHORT_MONTHS_PT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

const MAX_COMMITS_PER_REPO = 20_000;
const MAX_PRS_PER_REPO = 5_000;
const MAX_AHEAD_BEHIND_BRANCHES_PER_REPO = 60;
const STALE_BRANCH_DAYS = 30;

const PROMOTION_BRANCH_RE =
  /^(?:develop|dev|main|master|staging|homolog|homologacao|production|prod|release)$/i;

const GENERATED_REVIEW_NOISE_RE =
  /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|Gemfile\.lock|poetry\.lock|composer\.lock|Pipfile\.lock|go\.sum|Podfile\.lock|pubspec\.lock|packages\.lock\.json|drizzle\/meta\/.*_snapshot\.json|drizzle\/meta\/_journal\.json)$|\.(?:min\.js|min\.css|map|snap)$/i;

@Injectable()
export class RepositoryMetricsService {
  private readonly logger = new Logger(RepositoryMetricsService.name);

  constructor(
    @InjectRepository(CodeRepository)
    private readonly reposRepo: Repository<CodeRepository>,
    private readonly gitRunner: GitRunnerService,
  ) {}

  private resolveValidTimezone(tz?: string): string {
    const candidate = (tz || '').trim() || 'America/Sao_Paulo';
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone: candidate });
      return candidate;
    } catch {
      return 'America/Sao_Paulo';
    }
  }

  private createDatePartsExtractor(timeZone: string): (date: Date) => LocalDateParts {
    const dtf = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
      weekday: 'short',
    });

    return (date: Date): LocalDateParts => {
      const parts = dtf.formatToParts(date);
      let yearStr = '1970';
      let monthStr = '01';
      let dayStr = '01';
      let hourStr = '00';
      let weekdayStr = 'Thu';

      for (const p of parts) {
        if (p.type === 'year') yearStr = p.value;
        else if (p.type === 'month') monthStr = p.value;
        else if (p.type === 'day') dayStr = p.value;
        else if (p.type === 'hour') hourStr = p.value;
        else if (p.type === 'weekday') weekdayStr = p.value;
      }

      const rawHour = parseInt(hourStr, 10);
      const hour = Number.isFinite(rawHour) ? rawHour % 24 : 0;
      const year = parseInt(yearStr, 10) || 1970;
      const month = parseInt(monthStr, 10) || 1;
      const day = parseInt(dayStr, 10) || 1;
      const weekday = WEEKDAY_MAP[weekdayStr] ?? 0;

      return {
        dateKey: `${yearStr}-${monthStr}-${dayStr}`,
        year,
        month,
        day,
        hour,
        weekday,
      };
    };
  }

  private cleanWebUrl(webUrl: string | null): string | null {
    if (!webUrl) return null;
    const trimmed = webUrl.trim().replace(/\/+$/, '').replace(/\.git$/i, '');
    if (!/^https?:\/\//i.test(trimmed)) return null;
    return trimmed;
  }

  private buildCommitUrl(webUrl: string | null, sha: string): string | null {
    const base = this.cleanWebUrl(webUrl);
    if (!base) return null;
    return `${base}/commit/${encodeURIComponent(sha)}`;
  }

  private buildBranchUrl(webUrl: string | null, branchName: string): string | null {
    const base = this.cleanWebUrl(webUrl);
    if (!base) return null;
    const encodedBranch = branchName
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    return `${base}/tree/${encodedBranch}`;
  }

  private async hasLocalGitDir(safePath: string): Promise<boolean> {
    try {
      await access(path.join(safePath, '.git'));
      return true;
    } catch {
      return false;
    }
  }

  private async resolveBaseRef(safePath: string, defaultBranch: string): Promise<string | null> {
    const candidates = [
      `refs/remotes/origin/${defaultBranch}`,
      `refs/heads/${defaultBranch}`,
      'HEAD',
    ];
    for (const ref of candidates) {
      try {
        await execFileAsync(
          'git',
          ['-C', safePath, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`],
          { timeout: 10_000 },
        );
        return ref;
      } catch {
        // tenta próximo candidato
      }
    }
    return null;
  }

  private async extractRepoOpenBranches(
    repo: CodeRepository,
    safePath: string,
    baseRef: string | null,
    nowMs: number,
  ): Promise<RepositoryOpenBranchMetric[]> {
    let stdout = '';
    try {
      const res = await execFileAsync(
        'git',
        [
          '-C',
          safePath,
          'for-each-ref',
          '--sort=-committerdate',
          '--format=%(refname:lstrip=3)%1f%(symref)%1f%(objectname:short)%1f%(authorname)%1f%(authoremail:trim)%1f%(committerdate:iso-strict)%1f%(subject)',
          'refs/remotes/origin',
        ],
        { timeout: 20_000, maxBuffer: 10 * 1024 * 1024 },
      );
      stdout = res.stdout;
    } catch (err) {
      this.logger.warn(
        `Falha ao listar branches de ${repo.fullName}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return [];
    }

    const mergedBranches = new Set<string>();
    if (baseRef) {
      try {
        const mergedRes = await execFileAsync(
          'git',
          [
            '-C',
            safePath,
            'for-each-ref',
            `--merged=${baseRef}`,
            '--format=%(refname:lstrip=3)',
            'refs/remotes/origin',
          ],
          { timeout: 15_000, maxBuffer: 5 * 1024 * 1024 },
        );
        for (const line of mergedRes.stdout.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed) mergedBranches.add(trimmed);
        }
      } catch {
        // ignora caso falhe
      }
    }

    const rawBranches: Array<{
      name: string;
      shortSha: string;
      authorName: string;
      authorEmail: string;
      lastCommitAt: string;
      ageDays: number;
      isStale: boolean;
      isMerged: boolean;
      subject: string;
    }> = [];

    for (const line of stdout.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parts = line.split('\x1f');
      if (parts.length < 7) continue;
      const [branchName, symref, shortSha, authorName, authorEmail, dateIso, ...subjectRest] = parts;
      if (!branchName || symref || branchName === 'HEAD' || branchName === repo.defaultBranch) {
        continue;
      }

      const parsedMs = Date.parse(dateIso);
      const validIso = Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : new Date(nowMs).toISOString();
      const ageDays = Number.isFinite(parsedMs)
        ? Math.max(0, Math.floor((nowMs - parsedMs) / 86_400_000))
        : 0;

      rawBranches.push({
        name: branchName,
        shortSha: shortSha || '',
        authorName: authorName || 'Desconhecido',
        authorEmail: authorEmail || '',
        lastCommitAt: validIso,
        ageDays,
        isStale: ageDays > STALE_BRANCH_DAYS,
        isMerged: mergedBranches.has(branchName),
        subject: subjectRest.join(' ').trim(),
      });
    }

    const results: RepositoryOpenBranchMetric[] = rawBranches.map((b) => ({
      repositoryId: repo.id,
      repositoryName: repo.fullName,
      defaultBranch: repo.defaultBranch,
      name: b.name,
      shortSha: b.shortSha,
      lastCommitAt: b.lastCommitAt,
      ageDays: b.ageDays,
      isStale: b.isStale,
      isMerged: b.isMerged,
      aheadCount: b.isMerged ? 0 : null,
      behindCount: null,
      authorName: b.authorName,
      authorEmail: b.authorEmail,
      subject: b.subject,
      branchUrl: this.buildBranchUrl(repo.webUrl, b.name),
    }));

    if (baseRef && results.length > 0) {
      const toInspect = results.slice(0, MAX_AHEAD_BEHIND_BRANCHES_PER_REPO);
      const batchSize = 8;
      for (let i = 0; i < toInspect.length; i += batchSize) {
        const batch = toInspect.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (item) => {
            try {
              const { stdout: countOut } = await execFileAsync(
                'git',
                [
                  '-C',
                  safePath,
                  'rev-list',
                  '--left-right',
                  '--count',
                  `${baseRef}...refs/remotes/origin/${item.name}`,
                ],
                { timeout: 10_000 },
              );
              const tokens = countOut.trim().split(/\s+/);
              if (tokens.length >= 2) {
                const behind = parseInt(tokens[0], 10);
                const ahead = parseInt(tokens[1], 10);
                item.behindCount = Number.isFinite(behind) ? behind : null;
                item.aheadCount = Number.isFinite(ahead) ? ahead : null;
                if (item.aheadCount === 0) {
                  item.isMerged = true;
                }
              }
            } catch {
              // mantém fallback
            }
          }),
        );
      }
    }

    return results;
  }

  private async extractRepoCommits(params: {
    repo: CodeRepository;
    safePath: string;
    baseRef: string | null;
    branchScope: MetricsBranchScope;
    sinceDate: Date | null;
  }): Promise<{ commits: ParsedGitCommit[]; truncated: boolean }> {
    const { repo, safePath, baseRef, branchScope, sinceDate } = params;
    if (!baseRef && branchScope === 'default') {
      return { commits: [], truncated: false };
    }

    const args = ['-C', safePath, 'log'];
    if (branchScope === 'all') {
      args.push('--remotes=origin');
    } else if (baseRef) {
      args.push(baseRef);
    }

    if (sinceDate) {
      args.push(`--since=${sinceDate.toISOString()}`);
    }

    args.push(
      `--max-count=${MAX_COMMITS_PER_REPO + 1}`,
      '--pretty=format:%x1e%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%cI%x1f%P%x1f%s',
      '--numstat',
    );

    let stdout = '';
    try {
      const res = await execFileAsync('git', args, {
        timeout: 45_000,
        maxBuffer: 64 * 1024 * 1024,
      });
      stdout = res.stdout;
    } catch (err) {
      this.logger.warn(
        `Falha ao extrair git log de ${repo.fullName}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return { commits: [], truncated: false };
    }

    const sinceMs = sinceDate ? sinceDate.getTime() : null;
    const commits: ParsedGitCommit[] = [];
    let current: ParsedGitCommit | null = null;
    let truncated = false;

    const flushCurrent = () => {
      if (!current) return;
      if (sinceMs !== null && current.committerDate.getTime() < sinceMs) {
        current = null;
        return;
      }
      if (commits.length >= MAX_COMMITS_PER_REPO) {
        truncated = true;
        current = null;
        return;
      }
      commits.push(current);
      current = null;
    };

    for (const rawLine of stdout.split('\n')) {
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
      if (line.startsWith('\x1e')) {
        flushCurrent();
        if (truncated) break;

        const fields = line.slice(1).split('\x1f');
        if (fields.length < 8) continue;

        const sha = fields[0];
        const shortSha = fields[1];
        const authorName = fields[2]?.trim() || 'Desconhecido';
        const authorEmail = fields[3]?.trim() || '';
        const authorIso = fields[4];
        const committerIso = fields[5];
        const parentsRaw = fields[6]?.trim() || '';
        const subject = fields.slice(7).join(' ').trim();

        const authorMs = Date.parse(authorIso);
        const committerMs = Date.parse(committerIso);
        if (!Number.isFinite(authorMs) && !Number.isFinite(committerMs)) {
          continue;
        }
        const authorDate = new Date(Number.isFinite(authorMs) ? authorMs : committerMs);
        const committerDate = new Date(Number.isFinite(committerMs) ? committerMs : authorMs);
        const parentCount = parentsRaw ? parentsRaw.split(/\s+/).filter(Boolean).length : 0;

        current = {
          repositoryId: repo.id,
          repositoryName: repo.fullName,
          webUrl: repo.webUrl,
          sha,
          shortSha,
          authorName,
          authorEmail,
          authorDate,
          committerDate,
          isMerge: parentCount > 1,
          subject,
          insertions: 0,
          deletions: 0,
          files: [],
        };
      } else if (current && line.length > 0) {
        const tab1 = line.indexOf('\t');
        const tab2 = tab1 > 0 ? line.indexOf('\t', tab1 + 1) : -1;
        if (tab1 > 0 && tab2 > tab1) {
          const insRaw = line.slice(0, tab1);
          const delRaw = line.slice(tab1 + 1, tab2);
          const filePath = line.slice(tab2 + 1).trim();
          const ins = insRaw === '-' ? 0 : parseInt(insRaw, 10) || 0;
          const del = delRaw === '-' ? 0 : parseInt(delRaw, 10) || 0;
          current.insertions += ins;
          current.deletions += del;
          if (filePath) {
            current.files.push({
              path: filePath,
              insertions: ins,
              deletions: del,
            });
          }
        }
      }
    }

    flushCurrent();
    return { commits, truncated };
  }

  private parsePrMergeSubject(
    subject: string,
  ): { prId: string; sourceBranch: string; isPromotion: boolean } | null {
    const ghMatch = subject.match(/^Merge pull request #(\d+) from ([^/\s]+)\/(.+)$/i);
    if (ghMatch) {
      const sourceBranch = ghMatch[3].trim();
      return {
        prId: `#${ghMatch[1]}`,
        sourceBranch,
        isPromotion: PROMOTION_BRANCH_RE.test(sourceBranch),
      };
    }

    const glMatch = subject.match(/^Merge branch '([^']+)'(?: of [^\s]+)? into (.+)$/i);
    if (glMatch && !/^origin\//i.test(glMatch[1].trim())) {
      const sourceBranch = glMatch[1].trim();
      return {
        prId: `branch:${sourceBranch}`,
        sourceBranch,
        isPromotion: PROMOTION_BRANCH_RE.test(sourceBranch),
      };
    }

    return null;
  }

  private async extractRepoPullRequests(params: {
    repo: CodeRepository;
    safePath: string;
    baseRef: string | null;
    branchScope: MetricsBranchScope;
    sinceDate: Date | null;
    parsedCommits: ParsedGitCommit[];
  }): Promise<{ prs: ParsedPullRequestStat[]; promotionMergesSkipped: number }> {
    const { repo, safePath, baseRef, branchScope, sinceDate, parsedCommits } = params;
    if (!baseRef && branchScope === 'default') {
      return { prs: [], promotionMergesSkipped: 0 };
    }

    let featureMergeCount = 0;
    let promotionMergeCount = 0;
    for (const c of parsedCommits) {
      if (!c.isMerge) continue;
      const meta = this.parsePrMergeSubject(c.subject);
      if (!meta) continue;
      if (meta.isPromotion) {
        promotionMergeCount += 1;
      } else {
        featureMergeCount += 1;
      }
    }

    const skipPromotions = featureMergeCount > 0;
    const promotionMergesSkipped = skipPromotions ? promotionMergeCount : 0;
    const targetMergeCount = skipPromotions ? featureMergeCount : promotionMergeCount;

    const prs: ParsedPullRequestStat[] = [];
    const seenPrNumbers = new Set<string>();

    if (targetMergeCount > 0) {
      const buildArgs = (usePerlRegex: boolean): string[] => {
        const a = ['-C', safePath, 'log'];
        if (branchScope === 'all') {
          a.push('--remotes=origin');
        } else if (baseRef) {
          a.push(baseRef);
        }
        if (sinceDate) {
          a.push(`--since=${sinceDate.toISOString()}`);
        }
        a.push('--merges');
        if (usePerlRegex && skipPromotions) {
          a.push(
            '--perl-regexp',
            '--grep=^Merge pull request #\\d+ from [^/\\s]+/(?!(?:develop|dev|main|master|staging|homolog|homologacao|production|prod|release)\\s*$)|^Merge branch \'(?!origin/)',
          );
        } else {
          a.push('-E', '--grep=^(Merge pull request #[0-9]+ from |Merge branch \')');
        }
        a.push(
          '--diff-merges=first-parent',
          `--max-count=${MAX_PRS_PER_REPO}`,
          '--pretty=format:%x1e%H%x1f%an%x1f%cI%x1f%s',
          '--numstat',
        );
        return a;
      };

      let stdout = '';
      try {
        const res = await execFileAsync('git', buildArgs(true), {
          timeout: 45_000,
          maxBuffer: 64 * 1024 * 1024,
        });
        stdout = res.stdout;
      } catch {
        try {
          const fallbackRes = await execFileAsync('git', buildArgs(false), {
            timeout: 45_000,
            maxBuffer: 64 * 1024 * 1024,
          });
          stdout = fallbackRes.stdout;
        } catch (err) {
          this.logger.warn(
            `Falha ao extrair diffs de PRs de ${repo.fullName}: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        }
      }

      const sinceMs = sinceDate ? sinceDate.getTime() : null;
      let current: ParsedPullRequestStat | null = null;

      const flushPr = () => {
        if (!current) return;
        if (sinceMs !== null && current.committedAt.getTime() < sinceMs) {
          current = null;
          return;
        }
        prs.push(current);
        current = null;
      };

      for (const rawLine of stdout.split('\n')) {
        const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
        if (line.startsWith('\x1e')) {
          flushPr();
          const fields = line.slice(1).split('\x1f');
          if (fields.length < 4) continue;
          const sha = fields[0];
          const mergerName = fields[1]?.trim() || 'Desconhecido';
          const committedIso = fields[2];
          const subject = fields.slice(3).join(' ').trim();

          const meta = this.parsePrMergeSubject(subject);
          if (!meta) continue;
          if (skipPromotions && meta.isPromotion) continue;

          const commitMs = Date.parse(committedIso);
          if (!Number.isFinite(commitMs)) continue;

          if (meta.prId.startsWith('#')) {
            seenPrNumbers.add(meta.prId.slice(1));
          }

          current = {
            repositoryId: repo.id,
            prKey: `${repo.id}::${sha}`,
            kind: 'merge',
            reviewerName: mergerName,
            committedAt: new Date(commitMs),
            rawInsertions: 0,
            rawDeletions: 0,
            rawFiles: 0,
            reviewInsertions: 0,
            reviewDeletions: 0,
            reviewFiles: 0,
          };
        } else if (current && line.length > 0) {
          const tab1 = line.indexOf('\t');
          const tab2 = tab1 > 0 ? line.indexOf('\t', tab1 + 1) : -1;
          if (tab1 > 0 && tab2 > tab1) {
            const insRaw = line.slice(0, tab1);
            const delRaw = line.slice(tab1 + 1, tab2);
            const filePath = line.slice(tab2 + 1).trim();
            const ins = insRaw === '-' ? 0 : parseInt(insRaw, 10) || 0;
            const del = delRaw === '-' ? 0 : parseInt(delRaw, 10) || 0;
            current.rawInsertions += ins;
            current.rawDeletions += del;
            current.rawFiles += 1;
            if (!filePath || !GENERATED_REVIEW_NOISE_RE.test(filePath)) {
              current.reviewInsertions += ins;
              current.reviewDeletions += del;
              current.reviewFiles += 1;
            }
          }
        }
      }
      flushPr();
    }

    // Detecta também PRs integrados via Squash & Merge (ex.: "feat: algo (#123)")
    for (const c of parsedCommits) {
      if (c.isMerge) continue;
      const squashMatch = c.subject.match(/\(#(\d+)\)\s*$/);
      if (!squashMatch) continue;
      const prNum = squashMatch[1];
      if (seenPrNumbers.has(prNum)) continue;
      seenPrNumbers.add(prNum);

      let rawIns = 0;
      let rawDel = 0;
      let revIns = 0;
      let revDel = 0;
      let revFiles = 0;
      for (const f of c.files) {
        rawIns += f.insertions;
        rawDel += f.deletions;
        if (!GENERATED_REVIEW_NOISE_RE.test(f.path)) {
          revIns += f.insertions;
          revDel += f.deletions;
          revFiles += 1;
        }
      }

      prs.push({
        repositoryId: repo.id,
        prKey: `${repo.id}::squash-${c.sha}`,
        kind: 'squash',
        reviewerName: c.authorName,
        committedAt: c.committerDate,
        rawInsertions: rawIns,
        rawDeletions: rawDel,
        rawFiles: c.files.length,
        reviewInsertions: revIns,
        reviewDeletions: revDel,
        reviewFiles: revFiles,
      });
    }

    return { prs, promotionMergesSkipped };
  }

  private buildCodeReviewMetrics(
    prs: ParsedPullRequestStat[],
    promotionMergesSkipped: number,
    extractParts: (d: Date) => LocalDateParts,
  ): RepositoryCodeReviewMetrics {
    const total = prs.length;
    if (total === 0) {
      return {
        totalPullRequests: 0,
        mergeCommitPrs: 0,
        squashPrs: 0,
        promotionMergesSkipped,
        activeReviewDays: 0,
        prsPerActiveReviewDay: 0,
        avgReviewInsertions: 0,
        avgReviewDeletions: 0,
        avgReviewLines: 0,
        medianReviewLines: 0,
        p90ReviewLines: 0,
        avgReviewFiles: 0,
        avgRawInsertions: 0,
        avgRawDeletions: 0,
        avgRawLines: 0,
        generatedNoisePct: 0,
        sizeDistribution: {
          smallCount: 0,
          mediumCount: 0,
          largeCount: 0,
          xlargeCount: 0,
        },
        topReviewers: [],
      };
    }

    let mergeCommitPrs = 0;
    let squashPrs = 0;
    let sumRevIns = 0;
    let sumRevDel = 0;
    let sumRevFiles = 0;
    let sumRawIns = 0;
    let sumRawDel = 0;

    let smallCount = 0;
    let mediumCount = 0;
    let largeCount = 0;
    let xlargeCount = 0;

    const reviewDaysSet = new Set<string>();
    const reviewersMap = new Map<string, { name: string; count: number }>();
    const reviewTotals: number[] = [];

    for (const pr of prs) {
      if (pr.kind === 'merge') mergeCommitPrs += 1;
      else squashPrs += 1;

      sumRevIns += pr.reviewInsertions;
      sumRevDel += pr.reviewDeletions;
      sumRevFiles += pr.reviewFiles;
      sumRawIns += pr.rawInsertions;
      sumRawDel += pr.rawDeletions;

      const revTotal = pr.reviewInsertions + pr.reviewDeletions;
      reviewTotals.push(revTotal);

      if (revTotal <= 200) smallCount += 1;
      else if (revTotal <= 500) mediumCount += 1;
      else if (revTotal <= 1000) largeCount += 1;
      else xlargeCount += 1;

      reviewDaysSet.add(extractParts(pr.committedAt).dateKey);

      if (pr.kind === 'merge' && pr.reviewerName) {
        const key = pr.reviewerName.toLowerCase();
        const existing = reviewersMap.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          reviewersMap.set(key, { name: pr.reviewerName, count: 1 });
        }
      }
    }

    reviewTotals.sort((a, b) => a - b);
    const mid = Math.floor(total / 2);
    const medianReviewLines =
      total % 2 === 1
        ? reviewTotals[mid]
        : Math.round((reviewTotals[mid - 1] + reviewTotals[mid]) / 2);
    const p90Idx = Math.min(total - 1, Math.floor(total * 0.9));
    const p90ReviewLines = reviewTotals[p90Idx];

    const sumRevLines = sumRevIns + sumRevDel;
    const sumRawLines = sumRawIns + sumRawDel;
    const generatedLines = Math.max(0, sumRawLines - sumRevLines);
    const generatedNoisePct =
      sumRawLines > 0 ? Number(((generatedLines / sumRawLines) * 100).toFixed(1)) : 0;

    const activeReviewDays = reviewDaysSet.size;
    const topReviewers = Array.from(reviewersMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
      .map((r) => ({
        name: r.name,
        mergedCount: r.count,
        sharePct:
          mergeCommitPrs > 0
            ? Number(((r.count / mergeCommitPrs) * 100).toFixed(1))
            : 0,
      }));

    return {
      totalPullRequests: total,
      mergeCommitPrs,
      squashPrs,
      promotionMergesSkipped,
      activeReviewDays,
      prsPerActiveReviewDay:
        activeReviewDays > 0 ? Number((total / activeReviewDays).toFixed(1)) : 0,
      avgReviewInsertions: Math.round(sumRevIns / total),
      avgReviewDeletions: Math.round(sumRevDel / total),
      avgReviewLines: Math.round(sumRevLines / total),
      medianReviewLines,
      p90ReviewLines,
      avgReviewFiles: Number((sumRevFiles / total).toFixed(1)),
      avgRawInsertions: Math.round(sumRawIns / total),
      avgRawDeletions: Math.round(sumRawDel / total),
      avgRawLines: Math.round(sumRawLines / total),
      generatedNoisePct,
      sizeDistribution: {
        smallCount,
        mediumCount,
        largeCount,
        xlargeCount,
      },
      topReviewers,
    };
  }

  private parseUtcDateKey(dateKey: string): Date {
    const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
    return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  }

  private formatUtcDateKey(d: Date): string {
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private getMondayDateKey(dateKey: string): string {
    const d = this.parseUtcDateKey(dateKey);
    const dow = d.getUTCDay(); // 0 = Dom .. 6 = Sáb
    const diffToMonday = dow === 0 ? -6 : 1 - dow;
    d.setUTCDate(d.getUTCDate() + diffToMonday);
    return this.formatUtcDateKey(d);
  }

  private getMonthKey(dateKey: string): string {
    return `${dateKey.slice(0, 7)}-01`;
  }

  private formatBucketLabel(bucketKey: string, granularity: MetricsTimelineGranularity): string {
    const [yStr, mStr, dStr] = bucketKey.split('-');
    const monthIdx = Math.max(0, Math.min(11, (parseInt(mStr, 10) || 1) - 1));
    const monthShort = SHORT_MONTHS_PT[monthIdx];
    if (granularity === 'month') {
      return `${monthShort}/${yStr.slice(2)}`;
    }
    return `${dStr}/${mStr}`;
  }

  private buildTimeline(params: {
    commits: Array<{
      dateKey: string;
      authorKey: string;
      isMerge: boolean;
      insertions: number;
      deletions: number;
    }>;
    days: number | null;
    todayDateKey: string;
    sinceDateKey: string | null;
  }): { granularity: MetricsTimelineGranularity; points: RepositoryTimelinePoint[] } {
    const { commits, days, todayDateKey, sinceDateKey } = params;

    let minDateKey = sinceDateKey;
    if (!minDateKey) {
      for (const c of commits) {
        if (!minDateKey || c.dateKey < minDateKey) {
          minDateKey = c.dateKey;
        }
      }
    }

    if (!minDateKey) {
      return { granularity: 'day', points: [] };
    }

    const startUtc = this.parseUtcDateKey(minDateKey);
    const endUtc = this.parseUtcDateKey(todayDateKey);
    const spanDays = Math.max(
      1,
      Math.round((endUtc.getTime() - startUtc.getTime()) / 86_400_000) + 1,
    );

    const granularity: MetricsTimelineGranularity =
      (days !== null && days <= 90) || spanDays <= 90
        ? 'day'
        : spanDays <= 540
          ? 'week'
          : 'month';

    const toBucketKey = (dk: string): string => {
      if (granularity === 'day') return dk;
      if (granularity === 'week') return this.getMondayDateKey(dk);
      return this.getMonthKey(dk);
    };

    const bucketMap = new Map<
      string,
      {
        commits: number;
        regularCommits: number;
        mergeCommits: number;
        insertions: number;
        deletions: number;
        authors: Set<string>;
      }
    >();

    const ensureBucket = (bk: string) => {
      let existing = bucketMap.get(bk);
      if (!existing) {
        existing = {
          commits: 0,
          regularCommits: 0,
          mergeCommits: 0,
          insertions: 0,
          deletions: 0,
          authors: new Set<string>(),
        };
        bucketMap.set(bk, existing);
      }
      return existing;
    };

    // Preenche todos os intervalos contínuos entre minDateKey e todayDateKey
    if (granularity === 'day') {
      const cursor = new Date(startUtc.getTime());
      while (cursor.getTime() <= endUtc.getTime()) {
        ensureBucket(this.formatUtcDateKey(cursor));
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
    } else if (granularity === 'week') {
      const cursor = this.parseUtcDateKey(this.getMondayDateKey(minDateKey));
      const endMonday = this.parseUtcDateKey(this.getMondayDateKey(todayDateKey));
      while (cursor.getTime() <= endMonday.getTime()) {
        ensureBucket(this.formatUtcDateKey(cursor));
        cursor.setUTCDate(cursor.getUTCDate() + 7);
      }
    } else {
      const cursor = this.parseUtcDateKey(this.getMonthKey(minDateKey));
      const endMonth = this.parseUtcDateKey(this.getMonthKey(todayDateKey));
      while (cursor.getTime() <= endMonth.getTime()) {
        ensureBucket(this.formatUtcDateKey(cursor));
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      }
    }

    for (const c of commits) {
      const clampedKey = sinceDateKey && c.dateKey < sinceDateKey ? sinceDateKey : c.dateKey;
      const bk = toBucketKey(clampedKey);
      const entry = ensureBucket(bk);
      entry.commits += 1;
      if (c.isMerge) {
        entry.mergeCommits += 1;
      } else {
        entry.regularCommits += 1;
      }
      entry.insertions += c.insertions;
      entry.deletions += c.deletions;
      entry.authors.add(c.authorKey);
    }

    const sortedKeys = Array.from(bucketMap.keys()).sort();
    const points: RepositoryTimelinePoint[] = sortedKeys.map((bk) => {
      const b = bucketMap.get(bk)!;
      return {
        date: bk,
        label: this.formatBucketLabel(bk, granularity),
        commits: b.commits,
        regularCommits: b.regularCommits,
        mergeCommits: b.mergeCommits,
        insertions: b.insertions,
        deletions: b.deletions,
        authorsCount: b.authors.size,
      };
    });

    return { granularity, points };
  }

  private buildActivityCalendar(params: {
    commits: Array<{
      authorDateKey: string;
      commitDateKey: string;
      authorKey: string;
      insertions: number;
      deletions: number;
    }>;
    days: number | null;
    todayDateKey: string;
  }): RepositoryActivityCalendar {
    const { commits, days, todayDateKey } = params;
    const endUtc = this.parseUtcDateKey(todayDateKey);

    let cappedToYear = false;
    let spanDays: number;

    if (days !== null && days > 0) {
      if (days > 365) {
        spanDays = 365;
        cappedToYear = true;
      } else {
        spanDays = days;
      }
    } else {
      spanDays = 365;
      let minCommitKey: string | null = null;
      for (const c of commits) {
        if (!minCommitKey || c.authorDateKey < minCommitKey) {
          minCommitKey = c.authorDateKey;
        }
      }
      const yearStartKey = this.formatUtcDateKey(
        new Date(endUtc.getTime() - 364 * 86_400_000),
      );
      if (minCommitKey && minCommitKey < yearStartKey) {
        cappedToYear = true;
      }
    }

    const startUtc = new Date(endUtc.getTime() - (spanDays - 1) * 86_400_000);
    const startDateKey = this.formatUtcDateKey(startUtc);

    const dayMap = new Map<
      string,
      {
        weekday: number;
        commits: number;
        insertions: number;
        deletions: number;
        authors: Set<string>;
      }
    >();

    const cursor = new Date(startUtc.getTime());
    while (cursor.getTime() <= endUtc.getTime()) {
      const dk = this.formatUtcDateKey(cursor);
      dayMap.set(dk, {
        weekday: cursor.getUTCDay(),
        commits: 0,
        insertions: 0,
        deletions: 0,
        authors: new Set<string>(),
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    for (const c of commits) {
      const targetKey =
        c.authorDateKey >= startDateKey && c.authorDateKey <= todayDateKey
          ? c.authorDateKey
          : c.commitDateKey >= startDateKey && c.commitDateKey <= todayDateKey
            ? c.commitDateKey
            : null;
      if (!targetKey) continue;
      const bucket = dayMap.get(targetKey);
      if (!bucket) continue;
      bucket.commits += 1;
      bucket.insertions += c.insertions;
      bucket.deletions += c.deletions;
      bucket.authors.add(c.authorKey);
    }

    const calendarDays: RepositoryCalendarDay[] = [];
    let activeDays = 0;
    let maxDailyCommits = 0;
    let longestStreakDays = 0;
    let runningStreak = 0;

    for (const [date, entry] of dayMap.entries()) {
      if (entry.commits > 0) {
        activeDays += 1;
        runningStreak += 1;
        if (runningStreak > longestStreakDays) {
          longestStreakDays = runningStreak;
        }
        if (entry.commits > maxDailyCommits) {
          maxDailyCommits = entry.commits;
        }
      } else {
        runningStreak = 0;
      }

      calendarDays.push({
        date,
        weekday: entry.weekday,
        commits: entry.commits,
        insertions: entry.insertions,
        deletions: entry.deletions,
        authorsCount: entry.authors.size,
      });
    }

    // Sequência atual (conta a partir de hoje; se hoje ainda está zerado, verifica a partir de ontem)
    let currentStreakDays = 0;
    let idx = calendarDays.length - 1;
    if (idx >= 0 && calendarDays[idx].commits === 0) {
      idx -= 1;
    }
    while (idx >= 0 && calendarDays[idx].commits > 0) {
      currentStreakDays += 1;
      idx -= 1;
    }

    return {
      startDate: startDateKey,
      endDate: todayDateKey,
      totalDays: calendarDays.length,
      activeDays,
      maxDailyCommits,
      longestStreakDays,
      currentStreakDays,
      cappedToYear,
      days: calendarDays,
    };
  }

  async getMetrics(query: RepositoryMetricsQuery): Promise<RepositoryMetricsResponse> {
    const timezone = this.resolveValidTimezone(query.timezone);
    const extractParts = this.createDatePartsExtractor(timezone);
    const branchScope: MetricsBranchScope = query.branchScope === 'all' ? 'all' : 'default';
    const excludeMerges = Boolean(query.excludeMerges);

    const rawDays = query.days;
    const days =
      rawDays !== undefined && rawDays !== null && Number.isFinite(rawDays) && rawDays > 0
        ? Math.min(Math.max(Math.floor(rawDays), 1), 3650)
        : null;

    const now = new Date();
    const nowMs = now.getTime();
    const todayParts = extractParts(now);

    let sinceDate: Date | null = null;
    let sinceDateKey: string | null = null;
    if (days !== null) {
      sinceDate = new Date(nowMs - days * 86_400_000);
      sinceDateKey = extractParts(sinceDate).dateKey;
    }

    const allRepos = await this.reposRepo.find({
      order: { fullName: 'ASC' },
    });

    if (query.repositoryId) {
      const exists = allRepos.find((r) => r.id === query.repositoryId);
      if (!exists) {
        throw new NotFoundException('Repositório não encontrado.');
      }
    }

    const candidateRepos = allRepos.filter(
      (r) =>
        r.status === CodeRepositoryStatus.READY ||
        r.status === CodeRepositoryStatus.SYNCING,
    );

    const targetRepos = query.repositoryId
      ? candidateRepos.filter((r) => r.id === query.repositoryId)
      : candidateRepos;

    const analyzedRepos: CodeRepository[] = [];
    const allParsedCommits: ParsedGitCommit[] = [];
    const allOpenBranches: RepositoryOpenBranchMetric[] = [];
    const allPullRequests: ParsedPullRequestStat[] = [];
    let totalPromotionMergesSkipped = 0;
    const breakdownList: RepositoryBreakdownMetric[] = [];
    let truncatedHistory = false;

    for (const repo of targetRepos) {
      let safePath: string;
      try {
        safePath = this.gitRunner.resolveSafeLocalPath(repo.localPath);
      } catch {
        continue;
      }

      if (!(await this.hasLocalGitDir(safePath))) {
        continue;
      }

      analyzedRepos.push(repo);
      const baseRef = await this.resolveBaseRef(safePath, repo.defaultBranch);

      const [branches, commitResult] = await Promise.all([
        this.extractRepoOpenBranches(repo, safePath, baseRef, nowMs),
        this.extractRepoCommits({
          repo,
          safePath,
          baseRef,
          branchScope,
          sinceDate,
        }),
      ]);

      const prResult = await this.extractRepoPullRequests({
        repo,
        safePath,
        baseRef,
        branchScope,
        sinceDate,
        parsedCommits: commitResult.commits,
      });
      allPullRequests.push(...prResult.prs);
      totalPromotionMergesSkipped += prResult.promotionMergesSkipped;

      if (commitResult.truncated) {
        truncatedHistory = true;
      }

      allOpenBranches.push(...branches);

      const repoFilteredCommits = excludeMerges
        ? commitResult.commits.filter((c) => !c.isMerge)
        : commitResult.commits;

      allParsedCommits.push(...commitResult.commits);

      const repoAuthors = new Set<string>();
      let repoIns = 0;
      let repoDel = 0;
      let repoMerges = 0;

      for (const c of repoFilteredCommits) {
        const aKey = (c.authorEmail || c.authorName).toLowerCase();
        repoAuthors.add(aKey);
        repoIns += c.insertions;
        repoDel += c.deletions;
        if (c.isMerge) repoMerges += 1;
      }

      breakdownList.push({
        repositoryId: repo.id,
        fullName: repo.fullName,
        defaultBranch: repo.defaultBranch,
        language: repo.language,
        lastSyncedAt: repo.lastSyncedAt ? repo.lastSyncedAt.toISOString() : null,
        commits: repoFilteredCommits.length,
        mergeCommits: repoMerges,
        activeAuthors: repoAuthors.size,
        insertions: repoIns,
        deletions: repoDel,
        openBranchesCount: branches.length,
        staleBranchesCount: branches.filter((b) => b.isStale).length,
        unmergedBranchesCount: branches.filter((b) => !b.isMerged).length,
      });
    }

    const observedMergeCommits = allParsedCommits.filter((c) => c.isMerge).length;
    const effectiveCommits = excludeMerges
      ? allParsedCommits.filter((c) => !c.isMerge)
      : allParsedCommits;

    const byHour: RepositoryHourBucket[] = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}h`,
      commits: 0,
      insertions: 0,
      deletions: 0,
    }));

    const byWeekday: RepositoryWeekdayBucket[] = WEEKDAY_LABELS.map((w) => ({
      ...w,
      commits: 0,
      insertions: 0,
      deletions: 0,
    }));

    const punchMatrix: number[][] = Array.from({ length: 7 }, () =>
      Array.from({ length: 24 }, () => 0),
    );

    const authorsMap = new Map<
      string,
      {
        name: string;
        email: string;
        commits: number;
        regularCommits: number;
        mergeCommits: number;
        insertions: number;
        deletions: number;
        filesSet: Set<string>;
        activeDaysSet: Set<string>;
        reposSet: Set<string>;
        firstCommitMs: number;
        lastCommitMs: number;
      }
    >();

    const hotFilesMap = new Map<
      string,
      {
        repositoryId: string;
        repositoryName: string;
        path: string;
        commits: number;
        insertions: number;
        deletions: number;
      }
    >();

    const globalFilesSet = new Set<string>();
    const globalActiveDaysSet = new Set<string>();
    const timelineInputs: Array<{
      dateKey: string;
      authorKey: string;
      isMerge: boolean;
      insertions: number;
      deletions: number;
    }> = [];
    const calendarInputs: Array<{
      authorDateKey: string;
      commitDateKey: string;
      authorKey: string;
      insertions: number;
      deletions: number;
    }> = [];

    let totalInsertions = 0;
    let totalDeletions = 0;
    let regularCommits = 0;
    let mergeCommits = 0;
    let weekendCommitsCount = 0;
    let businessHoursCommitsCount = 0;

    for (const c of effectiveCommits) {
      const authorLocal = extractParts(c.authorDate);
      const commitLocal = extractParts(c.committerDate);

      if (c.isMerge) {
        mergeCommits += 1;
      } else {
        regularCommits += 1;
      }

      totalInsertions += c.insertions;
      totalDeletions += c.deletions;
      globalActiveDaysSet.add(authorLocal.dateKey);

      const hourBucket = byHour[authorLocal.hour];
      hourBucket.commits += 1;
      hourBucket.insertions += c.insertions;
      hourBucket.deletions += c.deletions;

      const weekdayBucket = byWeekday[authorLocal.weekday];
      weekdayBucket.commits += 1;
      weekdayBucket.insertions += c.insertions;
      weekdayBucket.deletions += c.deletions;

      punchMatrix[authorLocal.weekday][authorLocal.hour] += 1;

      if (weekdayBucket.isWeekend) {
        weekendCommitsCount += 1;
      } else if (authorLocal.hour >= 8 && authorLocal.hour < 19) {
        businessHoursCommitsCount += 1;
      }

      const authorKey = (c.authorEmail || c.authorName).trim().toLowerCase();
      const authorMs = c.authorDate.getTime();
      let authorAcc = authorsMap.get(authorKey);
      if (!authorAcc) {
        authorAcc = {
          name: c.authorName,
          email: c.authorEmail,
          commits: 0,
          regularCommits: 0,
          mergeCommits: 0,
          insertions: 0,
          deletions: 0,
          filesSet: new Set<string>(),
          activeDaysSet: new Set<string>(),
          reposSet: new Set<string>(),
          firstCommitMs: authorMs,
          lastCommitMs: authorMs,
        };
        authorsMap.set(authorKey, authorAcc);
      } else if (authorMs > authorAcc.lastCommitMs) {
        authorAcc.lastCommitMs = authorMs;
        if (c.authorName) authorAcc.name = c.authorName;
        if (c.authorEmail) authorAcc.email = c.authorEmail;
      }
      if (authorMs < authorAcc.firstCommitMs) {
        authorAcc.firstCommitMs = authorMs;
      }

      authorAcc.commits += 1;
      if (c.isMerge) {
        authorAcc.mergeCommits += 1;
      } else {
        authorAcc.regularCommits += 1;
      }
      authorAcc.insertions += c.insertions;
      authorAcc.deletions += c.deletions;
      authorAcc.activeDaysSet.add(authorLocal.dateKey);
      authorAcc.reposSet.add(c.repositoryId);

      for (const f of c.files) {
        const scopedFile = `${c.repositoryId}::${f.path}`;
        globalFilesSet.add(scopedFile);
        authorAcc.filesSet.add(scopedFile);

        let hf = hotFilesMap.get(scopedFile);
        if (!hf) {
          hf = {
            repositoryId: c.repositoryId,
            repositoryName: c.repositoryName,
            path: f.path,
            commits: 0,
            insertions: 0,
            deletions: 0,
          };
          hotFilesMap.set(scopedFile, hf);
        }
        hf.commits += 1;
        hf.insertions += f.insertions;
        hf.deletions += f.deletions;
      }

      timelineInputs.push({
        dateKey: commitLocal.dateKey,
        authorKey,
        isMerge: c.isMerge,
        insertions: c.insertions,
        deletions: c.deletions,
      });
      calendarInputs.push({
        authorDateKey: authorLocal.dateKey,
        commitDateKey: commitLocal.dateKey,
        authorKey,
        insertions: c.insertions,
        deletions: c.deletions,
      });
    }

    const totalCommits = effectiveCommits.length;

    const punchCells: RepositoryPunchcardCell[] = [];
    let maxCellCommits = 0;
    for (let day = 0; day < 7; day += 1) {
      for (let hour = 0; hour < 24; hour += 1) {
        const count = punchMatrix[day][hour];
        if (count > maxCellCommits) maxCellCommits = count;
        punchCells.push({ day, hour, commits: count });
      }
    }

    let peakHour: { hour: number; label: string; commits: number } | null = null;
    for (const h of byHour) {
      if (h.commits > 0 && (!peakHour || h.commits > peakHour.commits)) {
        peakHour = { hour: h.hour, label: h.label, commits: h.commits };
      }
    }

    let peakWeekday: { day: number; label: string; commits: number } | null = null;
    for (const w of byWeekday) {
      if (w.commits > 0 && (!peakWeekday || w.commits > peakWeekday.commits)) {
        peakWeekday = { day: w.day, label: w.fullLabel, commits: w.commits };
      }
    }

    const authors: RepositoryAuthorMetric[] = Array.from(authorsMap.values())
      .sort((a, b) => b.commits - a.commits || b.insertions + b.deletions - (a.insertions + a.deletions))
      .slice(0, 2000)
      .map((a) => ({
        name: a.name,
        email: a.email,
        commits: a.commits,
        regularCommits: a.regularCommits,
        mergeCommits: a.mergeCommits,
        sharePct: totalCommits > 0 ? Number(((a.commits / totalCommits) * 100).toFixed(1)) : 0,
        insertions: a.insertions,
        deletions: a.deletions,
        netLines: a.insertions - a.deletions,
        filesTouched: a.filesSet.size,
        activeDays: a.activeDaysSet.size,
        repositoriesCount: a.reposSet.size,
        firstCommitAt: new Date(a.firstCommitMs).toISOString(),
        lastCommitAt: new Date(a.lastCommitMs).toISOString(),
      }));

    const sortedOpenBranches = [...allOpenBranches]
      .sort((a, b) => {
        if (a.isMerged !== b.isMerged) return a.isMerged ? 1 : -1;
        return Date.parse(b.lastCommitAt) - Date.parse(a.lastCommitAt);
      })
      .slice(0, 2000);

    const openBranchesCount = allOpenBranches.length;
    const staleBranchesCount = allOpenBranches.filter((b) => b.isStale).length;
    const activeBranchesCount = openBranchesCount - staleBranchesCount;
    const mergedBranchesCount = allOpenBranches.filter((b) => b.isMerged).length;
    const unmergedBranchesCount = openBranchesCount - mergedBranchesCount;

    const hotFiles: RepositoryHotFileMetric[] = Array.from(hotFilesMap.values())
      .map((f) => ({
        ...f,
        churn: f.insertions + f.deletions,
      }))
      .sort((a, b) => b.commits - a.commits || b.churn - a.churn)
      .slice(0, 2000);

    const recentCommits: RepositoryRecentCommitMetric[] = [...effectiveCommits]
      .sort((a, b) => b.committerDate.getTime() - a.committerDate.getTime())
      .slice(0, 2000)
      .map((c) => ({
        repositoryId: c.repositoryId,
        repositoryName: c.repositoryName,
        sha: c.sha,
        shortSha: c.shortSha,
        authorName: c.authorName,
        authorEmail: c.authorEmail,
        authoredAt: c.authorDate.toISOString(),
        committedAt: c.committerDate.toISOString(),
        isMerge: c.isMerge,
        subject: c.subject,
        insertions: c.insertions,
        deletions: c.deletions,
        filesChanged: c.files.length,
        commitUrl: this.buildCommitUrl(c.webUrl, c.sha),
      }));

    const repositoryBreakdown = [...breakdownList].sort(
      (a, b) => b.commits - a.commits || b.openBranchesCount - a.openBranchesCount,
    );

    const timeline = this.buildTimeline({
      commits: timelineInputs,
      days,
      todayDateKey: todayParts.dateKey,
      sinceDateKey,
    });

    const codeReview = this.buildCodeReviewMetrics(
      allPullRequests,
      totalPromotionMergesSkipped,
      extractParts,
    );

    const activityCalendar = this.buildActivityCalendar({
      commits: calendarInputs,
      days,
      todayDateKey: todayParts.dateKey,
    });

    const activeDays = globalActiveDaysSet.size;

    return {
      scope: {
        repositoryId: query.repositoryId || null,
        days,
        since: sinceDate ? sinceDate.toISOString() : null,
        branchScope,
        timezone,
        excludeMerges,
        analyzedRepositoriesCount: analyzedRepos.length,
        totalReadyRepositoriesCount: candidateRepos.length,
        truncatedHistory,
        generatedAt: now.toISOString(),
        repositories: candidateRepos.map((r) => ({
          id: r.id,
          fullName: r.fullName,
          defaultBranch: r.defaultBranch,
          language: r.language,
          status: r.status,
          lastSyncedAt: r.lastSyncedAt ? r.lastSyncedAt.toISOString() : null,
        })),
      },
      summary: {
        totalCommits,
        regularCommits,
        mergeCommits,
        observedMergeCommits,
        activeAuthors: authorsMap.size,
        activeDays,
        avgCommitsPerActiveDay:
          activeDays > 0 ? Number((totalCommits / activeDays).toFixed(1)) : 0,
        insertions: totalInsertions,
        deletions: totalDeletions,
        netLines: totalInsertions - totalDeletions,
        filesChanged: globalFilesSet.size,
        openBranchesCount,
        activeBranchesCount,
        staleBranchesCount,
        unmergedBranchesCount,
        mergedBranchesCount,
        weekendCommitsCount,
        weekendCommitsPct:
          totalCommits > 0 ? Number(((weekendCommitsCount / totalCommits) * 100).toFixed(1)) : 0,
        businessHoursCommitsCount,
        businessHoursCommitsPct:
          totalCommits > 0
            ? Number(((businessHoursCommitsCount / totalCommits) * 100).toFixed(1))
            : 0,
        peakHour,
        peakWeekday,
      },
      timeline,
      byHour,
      byWeekday,
      punchcard: {
        maxCellCommits,
        cells: punchCells,
      },
      authors,
      openBranches: sortedOpenBranches,
      repositoryBreakdown,
      hotFiles,
      recentCommits,
      codeReview,
      activityCalendar,
    };
  }
}
