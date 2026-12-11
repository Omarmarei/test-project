import { AUD, EMAIL, TEAM } from './access-token';

/**
 * Made-up database URLs on two servers, logging in as the panel's two roles (RELAY step 94a2).
 * The main one is Neon's pooled address; `MAIN_DIRECT` is the same server's direct one.
 */
export const MAIN_URL = 'postgresql://lablo_admin@ep-main-1234-pooler.eu-central-1.aws.neon.example/neondb?sslmode=require';
export const MAIN_DIRECT = 'postgresql://lablo_admin@ep-main-1234.eu-central-1.aws.neon.example/neondb?sslmode=require';
export const ADMIN_URL = 'postgresql://lablo_admin_app@ep-panel-5678.eu-central-1.aws.neon.example/neondb?sslmode=require';

/** An env that passes `readAdminEnv` on Vercel. */
export const GOOD_ENV = { LABLO_ACCESS_TEAM: TEAM, LABLO_ACCESS_AUD: AUD, LABLO_ADMIN_EMAIL: EMAIL, DATABASE_URL: MAIN_URL, ADMIN_DATABASE_URL: ADMIN_URL };
