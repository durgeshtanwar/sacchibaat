export interface DeskConfig {
  id: string;
  name: string;
  name_en: string;
  slug: string;
  description: string;
  sort_order: number;
  legacyWpCatIds: number[];
}

export const NEWSROOM_CONFIG = {
  siteName: 'सच्ची बात',
  siteNameEn: 'Sacchi Baat',
  tagline: 'निष्पक्ष पत्रकारिता एवं बीकानेर की आवाज़',
  siteUrl: 'https://sacchi-baat-site.durgeshprojects.workers.dev',
  lang: 'hi',
  ogLocale: 'hi_IN',
  editionLabel: 'बीकानेर संस्करण',
  locationLabel: 'बीकानेर, राजस्थान',
  youtubeUrl: '',
  trustedOrigins: [
    'http://localhost:4321',
    'http://localhost:4322',
    'https://sacchi-baat-site.durgeshprojects.workers.dev',
  ],
  desks: [
    { id: 'desk-bikaner', name: 'बीकानेर', name_en: 'Bikaner', slug: 'bikaner', description: 'बीकानेर शहर व स्थानीय खबरें', sort_order: 1, legacyWpCatIds: [] },
    { id: 'desk-rajasthan', name: 'राजस्थान', name_en: 'Rajasthan', slug: 'rajasthan', description: 'राजस्थान प्रदेश समाचार', sort_order: 2, legacyWpCatIds: [] },
    { id: 'desk-politics', name: 'राजनीति', name_en: 'Politics', slug: 'bikaner-politics', description: 'राजनीतिक खबरें', sort_order: 3, legacyWpCatIds: [] },
    { id: 'desk-dharma', name: 'धर्म', name_en: 'Dharma', slug: 'bikaner-dharma', description: 'धर्म एवं संस्कृति', sort_order: 4, legacyWpCatIds: [] },
    { id: 'desk-business', name: 'व्यापार', name_en: 'Business', slug: 'bikaner-business', description: 'व्यापार व अर्थव्यवस्था', sort_order: 5, legacyWpCatIds: [] },
    { id: 'desk-sports', name: 'खेल', name_en: 'Sports', slug: 'bikaner-sports', description: 'खेल समाचार', sort_order: 6, legacyWpCatIds: [] },
    { id: 'desk-tech', name: 'टेक & शिक्षा', name_en: 'Tech & Education', slug: 'science-tech', description: 'तकनीक व शिक्षा समाचार', sort_order: 7, legacyWpCatIds: [] },
  ] as DeskConfig[],
};
