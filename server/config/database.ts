import { Prisma, PrismaClient } from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { env, parseMysqlConnectionInfo } from './env';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

let dbOfflineUntil = 0;

export function isDatabaseConnectionError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return true;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === 'P1001' || error.code === 'P1002' || error.code === 'P1003';
  }
  if (error instanceof Error) {
    return (
      error.message.includes("Can't reach database server") ||
      error.message.includes('ECONNREFUSED') ||
      error.message.includes('ETIMEDOUT')
    );
  }
  return false;
}

export function getPrismaClient(): PrismaClient | null {
  if (!env.DATABASE_URL) {
    return null;
  }

  if (!globalForPrisma.prisma) {
    try {
      globalForPrisma.prisma = new PrismaClient({
        log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
      });
    } catch (error) {
      console.warn('[AI Studio] Prisma initialization failed — using in-memory mock:', error);
      return null;
    }
  }

  return globalForPrisma.prisma;
}

export async function withPrismaOrMock<TPrisma, TMock = TPrisma>(
  prismaFn: (prisma: PrismaClient) => Promise<TPrisma>,
  mockFn: () => TMock | Promise<TMock>
): Promise<TPrisma | TMock> {
  const prisma = getPrismaClient();
  if (!prisma || Date.now() < dbOfflineUntil) {
    return await mockFn();
  }

  try {
    return await prismaFn(prisma);
  } catch (error) {
    if (isDatabaseConnectionError(error)) {
      dbOfflineUntil = Date.now() + 30_000;
      console.warn('[AI Studio] MySQL unreachable — falling back to in-memory mock');
      return await mockFn();
    }
    throw error;
  }
}

export function requirePrisma(): PrismaClient {
  const client = getPrismaClient();
  if (!client) {
    throw new AppError(
      'Database MySQL belum terhubung. Pastikan DATABASE_URL pada file .env sudah dikonfigurasi dan server MySQL 8 aktif.',
      503,
      'DATABASE_UNAVAILABLE'
    );
  }
  return client;
}

export interface DatabaseHealthResult {
  configured: boolean;
  connected: boolean;
  host: string | null;
  port: string | null;
  database: string | null;
  serverVersion: string | null;
  tableCount: number;
  latencyMs: number | null;
  message: string;
}

export async function testDatabaseConnection(): Promise<DatabaseHealthResult> {
  const info = parseMysqlConnectionInfo(env.DATABASE_URL);

  if (!info.configured || !env.DATABASE_URL) {
    return {
      configured: false,
      connected: false,
      host: null,
      port: null,
      database: null,
      serverVersion: null,
      tableCount: 0,
      latencyMs: null,
      message:
        'DATABASE_URL belum dikonfigurasi pada file .env. Salin .env.example menjadi .env dan isi koneksi MySQL 8 Anda.',
    };
  }

  const client = getPrismaClient();
  if (!client) {
    return {
      configured: true,
      connected: false,
      host: info.host,
      port: info.port,
      database: info.database,
      serverVersion: null,
      tableCount: 0,
      latencyMs: null,
      message: 'Prisma Client gagal diinisialisasi.',
    };
  }

  const startedAt = Date.now();
  try {
    const versionRows = await client.$queryRaw<Array<{ version: string }>>`SELECT VERSION() AS version`;
    const tableRows = await client.$queryRaw<Array<{ total: bigint }>>`
      SELECT COUNT(*) AS total
      FROM information_schema.tables
      WHERE table_schema = DATABASE()
    `;
    const latencyMs = Date.now() - startedAt;
    const serverVersion = versionRows[0]?.version ?? null;
    const tableCount = Number(tableRows[0]?.total ?? 0);

    return {
      configured: true,
      connected: true,
      host: info.host,
      port: info.port,
      database: info.database,
      serverVersion,
      tableCount,
      latencyMs,
      message:
        tableCount > 0
          ? `Terhubung ke MySQL (${serverVersion ?? 'MySQL 8'}) dengan ${tableCount} tabel aktif.`
          : 'Terhubung ke MySQL, namun tabel belum dibuat. Jalankan npm run prisma:migrate.',
    };
  } catch (error) {
    const errMessage = error instanceof Error ? error.message : 'Gagal menghubungi server MySQL.';
    return {
      configured: true,
      connected: false,
      host: info.host,
      port: info.port,
      database: info.database,
      serverVersion: null,
      tableCount: 0,
      latencyMs: Date.now() - startedAt,
      message: `Koneksi MySQL gagal: ${errMessage}`,
    };
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (globalForPrisma.prisma) {
    await globalForPrisma.prisma.$disconnect();
    globalForPrisma.prisma = undefined;
  }
}
