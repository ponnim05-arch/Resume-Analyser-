/** Server-side configuration derived from environment variables. */

export const APP_NAME = "AI Resume Analyzer";
export const SESSION_COOKIE = "ra_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export interface ServerConfig {
  databaseConfigured: boolean;
  authSecret: string | null;
  appUrl: string | null;
  retentionDays: number;
  exportTtlHours: number;
  email: { enabled: boolean; from: string };
  isProduction: boolean;
}

export function getServerConfig(): ServerConfig {
  const retention = Number(process.env.RETENTION_DAYS);
  const exportTtl = Number(process.env.EXPORT_TTL_HOURS);
  return {
    databaseConfigured: Boolean(process.env.DATABASE_URL?.trim()),
    authSecret: process.env.AUTH_SECRET?.trim() || null,
    appUrl: process.env.NEXT_PUBLIC_APP_URL?.trim() || null,
    retentionDays: Number.isFinite(retention) && retention > 0 ? retention : 365,
    exportTtlHours: Number.isFinite(exportTtl) && exportTtl > 0 ? exportTtl : 24,
    email: {
      enabled: Boolean(process.env.RESEND_API_KEY?.trim()),
      from: process.env.EMAIL_FROM?.trim() || "AI Resume Analyzer <onboarding@resend.dev>",
    },
    isProduction: process.env.NODE_ENV === "production",
  };
}
