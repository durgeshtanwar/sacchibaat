import { CMS_CONFIG } from '../config/cms.config';

export const ADMIN_BASE_PATH =
  ((CMS_CONFIG as any).adminBasePath as string | undefined) ||
  (CMS_CONFIG.vertical === 'newsroom' ? '/newsroom' : '/dashboard');
