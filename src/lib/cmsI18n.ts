import { CMS_CONFIG, type CmsLocale } from '../config/cms.config';

export interface CmsDictionary {
  nav: {
    pages: string;
    blocks: string;
    forms: string;
    stories: string;
    media: string;
    ads: string;
    menus: string;
    social: string;
    google: string;
    users: string;
    settings: string;
    viewLiveSite: string;
    liveSiteShort: string;
    logout: string;
    logoutShort: string;
    openMenu: string;
    closeMenu: string;
    addNew: string;
  };
  auth: {
    signInTitle: string;
    signInHeading: string;
    signInSubtitle: string;
    emailLabel: string;
    passwordLabel: string;
    signInBtn: string;
    signingIn: string;
    googleSignIn: string;
    forgotPasswordLink: string;
    backToSite: string;
    invalidCreds: string;
    networkError: string;
    forgotTitle: string;
    forgotHeading: string;
    forgotSubtitle: string;
    sendResetLink: string;
    sending: string;
    backToSignIn: string;
    resetTitle: string;
    resetHeading: string;
    resetSubtitle: string;
    newPasswordLabel: string;
    confirmPasswordLabel: string;
    updatePasswordBtn: string;
    updating: string;
    passwordMismatch: string;
    passwordMinLength: string;
    invalidEmailError: string;
    emailNotFoundGeneric: string;
    emailNotConfigured: string;
    resetEmailSent: string;
    requestProcessError: string;
    invalidResetLink: string;
    tokenInvalidOrUsed: string;
    tokenExpired: string;
    userNotFound: string;
    resetUpdateError: string;
    resetSuccessMsg: string;
  };
  common: {
    save: string;
    saving: string;
    saved: string;
    cancel: string;
    edit: string;
    delete: string;
    add: string;
    search: string;
    status: string;
    actions: string;
    loading: string;
    slug: string;
    title: string;
    active: string;
    inactive: string;
    confirmDelete: string;
  };
  adminTitles: {
    settings: string;
    menus: string;
    users: string;
    google: string;
    media: string;
    pages: string;
    blocks: string;
    forms: string;
  };
  settingsPage: {
    generalHeading: string;
    siteNameLabel: string;
    taglineLabel: string;
    editionLabel: string;
    locationLabel: string;
    contactEmailLabel: string;
    contactPhoneLabel: string;
    officeAddressLabel: string;
    footerAboutLabel: string;
    copyrightLabel: string;
    saveBtn: string;
  };
  menusPage: {
    heading: string;
    addItemHeading: string;
    labelField: string;
    urlField: string;
    orderField: string;
    parentField: string;
    noParent: string;
    addBtn: string;
    resetDefaultsBtn: string;
    emptyState: string;
  };
  usersPage: {
    heading: string;
    addUserHeading: string;
    nameLabel: string;
    emailLabel: string;
    passwordLabel: string;
    roleLabel: string;
    bylineLabel: string;
    createUserBtn: string;
    teamListHeading: string;
    bylinesHeading: string;
  };
  googlePage: {
    heading: string;
    connectedBadge: string;
    manualHeading: string;
    gscVerificationLabel: string;
    gscSiteUrlLabel: string;
    ga4MeasurementLabel: string;
    ga4PropertyLabel: string;
    adsensePublisherLabel: string;
    adsenseAutoAdsLabel: string;
    adsTxtLabel: string;
    saveBtn: string;
    connectGoogleBtn: string;
    disconnectBtn: string;
  };
  mediaPage: {
    heading: string;
    uploadBtn: string;
    searchPlaceholder: string;
    copyUrl: string;
    copied: string;
  };
}

const HI: CmsDictionary = {
  nav: {
    pages: 'पेज (Pages)',
    blocks: 'कंटेंट ब्लॉक्स (Blocks)',
    forms: 'फ़ॉर्म और लीड्स (Forms)',
    stories: 'Web Stories',
    media: 'मीडिया लाइब्रेरी',
    ads: 'विज्ञापन (Ads)',
    menus: 'नेविगेशन मेनू',
    social: 'सोशल लिंक',
    google: 'Google Kit',
    users: 'टीम और लेखक (Users)',
    settings: 'वेबसाइट सेटिंग्स',
    viewLiveSite: 'लाइव साइट देखें →',
    liveSiteShort: 'लाइव साइट',
    logout: 'लॉगआउट (Logout)',
    logoutShort: 'लॉगआउट',
    openMenu: 'मेनू खोलें',
    closeMenu: 'मेनू बंद करें',
    addNew: '+ नया जोड़ें',
  },
  auth: {
    signInTitle: 'साइन इन',
    signInHeading: 'TectraCMS लॉगिन',
    signInSubtitle: 'अपना ईमेल और पासवर्ड दर्ज करें',
    emailLabel: 'ईमेल पता',
    passwordLabel: 'पासवर्ड',
    signInBtn: 'लॉगिन करें',
    signingIn: 'लॉगिन हो रहा है...',
    googleSignIn: 'Google से साइन इन करें',
    forgotPasswordLink: 'पासवर्ड भूल गए?',
    backToSite: '← वेबसाइट पर वापस जाएं',
    invalidCreds: 'ईमेल या पासवर्ड गलत है।',
    networkError: 'नेटवर्क त्रुटि। कृपया पुनः प्रयास करें।',
    forgotTitle: 'पासवर्ड रीसेट',
    forgotHeading: 'पासवर्ड भूल गए?',
    forgotSubtitle: 'अपना पंजीकृत ईमेल दर्ज करें, हम आपको रीसेट लिंक भेजेंगे।',
    sendResetLink: 'रीसेट लिंक भेजें',
    sending: 'भेजा जा रहा है...',
    backToSignIn: '← लॉगिन पर वापस जाएं',
    resetTitle: 'नया पासवर्ड सेट करें',
    resetHeading: 'नया पासवर्ड बनाएं',
    resetSubtitle: 'कम से कम 8 अक्षरों का नया पासवर्ड दर्ज करें।',
    newPasswordLabel: 'नया पासवर्ड',
    confirmPasswordLabel: 'पासवर्ड की पुष्टि करें',
    updatePasswordBtn: 'पासवर्ड अपडेट करें',
    updating: 'अपडेट हो रहा है...',
    passwordMismatch: 'दोनों पासवर्ड मेल नहीं खाते।',
    passwordMinLength: 'नया पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।',
    invalidEmailError: 'कृपया सही ईमेल पता दर्ज करें।',
    emailNotFoundGeneric: 'यदि यह ईमेल पंजीकृत है, तो पासवर्ड रीसेट लिंक भेजा गया है।',
    emailNotConfigured: 'ईमेल सेवा इस साइट पर कॉन्फ़िगर नहीं है। कृपया अपने एडमिन से /newsroom/users से पासवर्ड रीसेट करने के लिए कहें।',
    resetEmailSent: 'पासवर्ड रीसेट लिंक आपके ईमेल पर भेज दिया गया है। कृपया इनबॉक्स/स्पैम जांचें।',
    requestProcessError: 'अनुरोध प्रोसेस करने में त्रुटि हुई।',
    invalidResetLink: 'अमान्य या अधूरा रीसेट लिंक।',
    tokenInvalidOrUsed: 'रीसेट लिंक अमान्य है या पहले ही उपयोग किया जा चुका है।',
    tokenExpired: 'रीसेट लिंक की समय-सीमा समाप्त हो चुकी है। कृपया नया लिंक मांगें।',
    userNotFound: 'उपयोगकर्ता नहीं मिला।',
    resetUpdateError: 'पासवर्ड बदलने में त्रुटि हुई।',
    resetSuccessMsg: 'पासवर्ड सफलतापूर्वक बदल गया है! अब आप लॉगिन कर सकते हैं।',
  },
  common: {
    save: 'सहेजें',
    saving: 'सहेजा जा रहा है...',
    saved: 'सहेजा गया!',
    cancel: 'रद्द करें',
    edit: 'संपादित करें',
    delete: 'हटाएं',
    add: 'जोड़ें',
    search: 'खोजें',
    status: 'स्थिति',
    actions: 'कार्रवाई',
    loading: 'लोड हो रहा है...',
    slug: 'स्लग (Slug)',
    title: 'शीर्षक',
    active: 'सक्रिय',
    inactive: 'निष्क्रिय',
    confirmDelete: 'क्या आप वाकई इसे हटाना चाहते हैं?',
  },
  adminTitles: {
    settings: 'वेबसाइट सेटिंग्स (Settings)',
    menus: 'नेविगेशन मेनू (Menus)',
    users: 'टीम और लेखक (Users & Roles)',
    google: 'Google Site Kit',
    media: 'मीडिया लाइब्रेरी (Media Library)',
    pages: 'पेज प्रबंधन (Pages)',
    blocks: 'कंटेंट ब्लॉक्स (Content Blocks)',
    forms: 'फ़ॉर्म और सबमिशन (Forms & Leads)',
  },
  settingsPage: {
    generalHeading: 'प्रकाशन एवं सामान्य सेटिंग्स',
    siteNameLabel: 'वेबसाइट / प्रकाशन का नाम',
    taglineLabel: 'टैगलाइन (Tagline)',
    editionLabel: 'संस्करण / उप-शीर्षक',
    locationLabel: 'स्थान (Location)',
    contactEmailLabel: 'संपर्क ईमेल',
    contactPhoneLabel: 'संपर्क फ़ोन',
    officeAddressLabel: 'कार्यालय का पता',
    footerAboutLabel: 'फ़ुटर परिचय',
    copyrightLabel: 'कॉपीराइट टेक्स्ट',
    saveBtn: 'सेटिंग्स सहेजें',
  },
  menusPage: {
    heading: 'नेविगेशन मेनू प्रबंधन',
    addItemHeading: 'नया मेनू आइटम जोड़ें',
    labelField: 'मेनू लेबल',
    urlField: 'लिंक (URL)',
    orderField: 'क्रम',
    parentField: 'पैरेंट आइटम',
    noParent: '— मुख्य स्तर (Top Level) —',
    addBtn: 'मेनू में जोड़ें',
    resetDefaultsBtn: 'डिफ़ॉल्ट मेनू रीसेट करें',
    emptyState: 'अभी कोई मेनू आइटम नहीं है।',
  },
  usersPage: {
    heading: 'टीम सदस्य और भूमिकाएं',
    addUserHeading: 'नया उपयोगकर्ता जोड़ें',
    nameLabel: 'पूरा नाम',
    emailLabel: 'ईमेल',
    passwordLabel: 'पासवर्ड',
    roleLabel: 'भूमिका (Role)',
    bylineLabel: 'बायलाइन / प्रोफ़ाइल',
    createUserBtn: 'उपयोगकर्ता बनाएं',
    teamListHeading: 'पंजीकृत टीम सदस्य',
    bylinesHeading: 'लेखक / बायलाइन प्रोफ़ाइल',
  },
  googlePage: {
    heading: 'Google Site Kit एवं SEO',
    connectedBadge: 'Google खाता जुड़ा हुआ है',
    manualHeading: 'मैन्युअल Google IDs और ads.txt',
    gscVerificationLabel: 'Search Console Verification Code',
    gscSiteUrlLabel: 'Search Console Site URL',
    ga4MeasurementLabel: 'GA4 Measurement ID (G-XXXX)',
    ga4PropertyLabel: 'GA4 Property ID',
    adsensePublisherLabel: 'AdSense Publisher ID (ca-pub-XXXX)',
    adsenseAutoAdsLabel: 'AdSense Auto Ads सक्षम करें',
    adsTxtLabel: 'कस्टम ads.txt सामग्री',
    saveBtn: 'Google सेटिंग्स सहेजें',
    connectGoogleBtn: 'Google से कनेक्ट करें',
    disconnectBtn: 'कनेक्शन हटाएं',
  },
  mediaPage: {
    heading: 'R2 मीडिया लाइब्रेरी',
    uploadBtn: 'नई छवि अपलोड करें',
    searchPlaceholder: 'फ़ाइल नाम से खोजें...',
    copyUrl: 'URL कॉपी करें',
    copied: 'कॉपी हो गया!',
  },
};

const EN: CmsDictionary = {
  nav: {
    pages: 'Pages',
    blocks: 'Content Blocks',
    forms: 'Forms & Leads',
    stories: 'Web Stories',
    media: 'Media Library',
    ads: 'Ad Slots',
    menus: 'Navigation Menus',
    social: 'Social Links',
    google: 'Google Kit',
    users: 'Team & Users',
    settings: 'Site Settings',
    viewLiveSite: 'View Live Site →',
    liveSiteShort: 'Live Site',
    logout: 'Logout',
    logoutShort: 'Logout',
    openMenu: 'Open Menu',
    closeMenu: 'Close Menu',
    addNew: '+ Add New',
  },
  auth: {
    signInTitle: 'Sign In',
    signInHeading: 'TectraCMS Sign In',
    signInSubtitle: 'Enter your email and password to continue',
    emailLabel: 'Email Address',
    passwordLabel: 'Password',
    signInBtn: 'Sign In',
    signingIn: 'Signing in...',
    googleSignIn: 'Sign in with Google',
    forgotPasswordLink: 'Forgot password?',
    backToSite: '← Back to Website',
    invalidCreds: 'Invalid email or password.',
    networkError: 'Network error. Please try again.',
    forgotTitle: 'Reset Password',
    forgotHeading: 'Forgot Password?',
    forgotSubtitle: 'Enter your registered email and we will send a reset link.',
    sendResetLink: 'Send Reset Link',
    sending: 'Sending...',
    backToSignIn: '← Back to Sign In',
    resetTitle: 'Set New Password',
    resetHeading: 'Create New Password',
    resetSubtitle: 'Enter a new password of at least 8 characters.',
    newPasswordLabel: 'New Password',
    confirmPasswordLabel: 'Confirm Password',
    updatePasswordBtn: 'Update Password',
    updating: 'Updating...',
    passwordMismatch: 'Passwords do not match.',
    passwordMinLength: 'New password must be at least 8 characters.',
    invalidEmailError: 'Please enter a valid email address.',
    emailNotFoundGeneric: 'If this email is registered, a password reset link has been sent.',
    emailNotConfigured: 'Email delivery is not configured on this site. Please ask an administrator to reset your password from /newsroom/users.',
    resetEmailSent: 'A password reset link has been sent to your email. Check your inbox or spam folder.',
    requestProcessError: 'Failed to process password reset request.',
    invalidResetLink: 'Invalid or incomplete reset link.',
    tokenInvalidOrUsed: 'Reset link is invalid or has already been used.',
    tokenExpired: 'Reset link has expired. Please request a new one.',
    userNotFound: 'User not found.',
    resetUpdateError: 'Error updating password.',
    resetSuccessMsg: 'Password updated successfully! You can now sign in.',
  },
  common: {
    save: 'Save',
    saving: 'Saving...',
    saved: 'Saved!',
    cancel: 'Cancel',
    edit: 'Edit',
    delete: 'Delete',
    add: 'Add',
    search: 'Search',
    status: 'Status',
    actions: 'Actions',
    loading: 'Loading...',
    slug: 'Slug',
    title: 'Title',
    active: 'Active',
    inactive: 'Inactive',
    confirmDelete: 'Are you sure you want to delete this item?',
  },
  adminTitles: {
    settings: 'Site Settings',
    menus: 'Navigation Menus',
    users: 'Team & Users',
    google: 'Google Site Kit',
    media: 'Media Library',
    pages: 'Pages Manager',
    blocks: 'Content Blocks',
    forms: 'Forms & Submissions',
  },
  settingsPage: {
    generalHeading: 'Site & General Settings',
    siteNameLabel: 'Site / Organization Name',
    taglineLabel: 'Tagline',
    editionLabel: 'Sub-brand / Edition Label',
    locationLabel: 'Location',
    contactEmailLabel: 'Contact Email',
    contactPhoneLabel: 'Contact Phone',
    officeAddressLabel: 'Office Address',
    footerAboutLabel: 'Footer About Text',
    copyrightLabel: 'Copyright Text',
    saveBtn: 'Save Settings',
  },
  menusPage: {
    heading: 'Navigation Menu Manager',
    addItemHeading: 'Add Menu Item',
    labelField: 'Menu Label',
    urlField: 'Target URL',
    orderField: 'Sort Order',
    parentField: 'Parent Item',
    noParent: '— Top Level —',
    addBtn: 'Add Menu Item',
    resetDefaultsBtn: 'Reset Defaults',
    emptyState: 'No menu items yet.',
  },
  usersPage: {
    heading: 'Team Members & Roles',
    addUserHeading: 'Add New User',
    nameLabel: 'Full Name',
    emailLabel: 'Email',
    passwordLabel: 'Password',
    roleLabel: 'Role',
    bylineLabel: 'Linked Profile / Byline',
    createUserBtn: 'Create User',
    teamListHeading: 'Registered Team Members',
    bylinesHeading: 'Author & Staff Profiles',
  },
  googlePage: {
    heading: 'Google Site Kit & SEO',
    connectedBadge: 'Google Account Connected',
    manualHeading: 'Manual Google IDs & ads.txt',
    gscVerificationLabel: 'Search Console Verification Code',
    gscSiteUrlLabel: 'Search Console Site URL',
    ga4MeasurementLabel: 'GA4 Measurement ID (G-XXXX)',
    ga4PropertyLabel: 'GA4 Property ID',
    adsensePublisherLabel: 'AdSense Publisher ID (ca-pub-XXXX)',
    adsenseAutoAdsLabel: 'Enable AdSense Auto Ads',
    adsTxtLabel: 'Custom ads.txt Content',
    saveBtn: 'Save Google Settings',
    connectGoogleBtn: 'Connect Google Account',
    disconnectBtn: 'Disconnect',
  },
  mediaPage: {
    heading: 'R2 Media Library',
    uploadBtn: 'Upload Image',
    searchPlaceholder: 'Search by filename...',
    copyUrl: 'Copy URL',
    copied: 'Copied!',
  },
};

export function getCmsI18n(locale: CmsLocale = CMS_CONFIG.locale): CmsDictionary {
  return locale === 'en' ? EN : HI;
}
