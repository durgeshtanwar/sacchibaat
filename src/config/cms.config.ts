import { NEWSROOM_CONFIG } from '../../newsroom.config';

export type CmsVertical = 'newsroom' | 'corporate' | 'clinic';
export type CmsLocale = 'hi' | 'en';
export type CmsModule =
  | 'articles'
  | 'desks'
  | 'stories'
  | 'ads'
  | 'liveBlog'
  | 'media'
  | 'menus'
  | 'social'
  | 'google'
  | 'users'
  | 'settings'
  | 'pages'
  | 'blocks'
  | 'forms';

export interface CmsLabels {
  posts: string;
  newPost: string;
  categories: string;
}

export interface CmsConfig {
  vertical: CmsVertical;
  locale: CmsLocale;
  siteName: string;
  siteUrl: string;
  trustedOrigins: string[];
  corsAllowedOrigins: string[];
  modules: CmsModule[];
  labels: CmsLabels;
}

const rawLang = String((NEWSROOM_CONFIG as any).lang || 'hi').toLowerCase();
const defaultLocale: CmsLocale = rawLang === 'en' ? 'en' : 'hi';
const defaultVertical: CmsVertical = ((NEWSROOM_CONFIG as any).vertical as CmsVertical) || 'newsroom';

const defaultModules: CmsModule[] =
  Array.isArray((NEWSROOM_CONFIG as any).modules) && (NEWSROOM_CONFIG as any).modules.length > 0
    ? (NEWSROOM_CONFIG as any).modules
    : defaultVertical === 'newsroom'
    ? [
        'articles',
        'desks',
        'stories',
        'ads',
        'liveBlog',
        'media',
        'menus',
        'social',
        'google',
        'users',
        'settings',
        'pages',
        'blocks',
        'forms',
      ]
    : ['pages', 'blocks', 'forms', 'articles', 'desks', 'media', 'menus', 'social', 'google', 'users', 'settings'];

function resolveDefaultLabels(vertical: CmsVertical, locale: CmsLocale): CmsLabels {
  const custom = (NEWSROOM_CONFIG as any).labels;
  if (custom && typeof custom === 'object') {
    return {
      posts: String(custom.posts || (locale === 'hi' ? 'खबरें (Articles)' : 'Posts')),
      newPost: String(custom.newPost || (locale === 'hi' ? 'नई खबर लिखें' : 'New Post')),
      categories: String(custom.categories || (locale === 'hi' ? 'श्रेणियां (Categories)' : 'Categories')),
    };
  }
  if (vertical === 'newsroom') {
    return locale === 'hi'
      ? { posts: 'खबरें (Articles)', newPost: 'नई खबर लिखें', categories: 'श्रेणियां (Categories)' }
      : { posts: 'Articles', newPost: 'New Article', categories: 'Desks & Categories' };
  }
  return locale === 'hi'
    ? { posts: 'ब्लॉग एवं अपडेट्स', newPost: 'नई पोस्ट लिखें', categories: 'श्रेणियां' }
    : { posts: 'Blog & Updates', newPost: 'New Post', categories: 'Categories' };
}

export const CMS_CONFIG: CmsConfig = {
  vertical: defaultVertical,
  locale: defaultLocale,
  siteName: String(NEWSROOM_CONFIG.siteName || 'TectraCMS'),
  siteUrl: String(NEWSROOM_CONFIG.siteUrl || 'https://example.workers.dev'),
  trustedOrigins: Array.isArray(NEWSROOM_CONFIG.trustedOrigins)
    ? NEWSROOM_CONFIG.trustedOrigins
    : ['http://localhost:4321'],
  corsAllowedOrigins: Array.isArray((NEWSROOM_CONFIG as any).corsAllowedOrigins)
    ? (NEWSROOM_CONFIG as any).corsAllowedOrigins
    : ['*'],
  modules: defaultModules,
  labels: resolveDefaultLabels(defaultVertical, defaultLocale),
};

export function isModuleEnabled(mod: CmsModule): boolean {
  return CMS_CONFIG.modules.includes(mod);
}

export function getPublicCorsHeaders(requestOrigin?: string | null): Record<string, string> {
  const allowed = CMS_CONFIG.corsAllowedOrigins;
  let allowOrigin = '*';
  if (!allowed.includes('*')) {
    if (requestOrigin && allowed.includes(requestOrigin)) {
      allowOrigin = requestOrigin;
    } else if (allowed.length > 0) {
      allowOrigin = allowed[0];
    }
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}
