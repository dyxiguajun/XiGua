const english = {
  navigation: "About navigation",
  backHome: "Back to homepage",
  back: "Back",
  backToGallery: "← Back",
  materials: "Materials",
  friendLinks: "Friend links",
  friendEmpty: "No friend links yet.",
  friendInfoTitle: "Link to this site",
  friendInfoCopy: "Copy",
  friendInfoName: "Site name",
  friendInfoDescription: "Description",
  friendInfoTagline: "XiGua's little site, always growing",
  friendInfoUrl: "Website",
  friendInfoAvatar: "Avatar URL",
  friendApplyTitle: "Request a friend link",
  friendApplyAdd: "Add this site to your links page first.",
  friendApplySend: "Email your site name, description, website and avatar URL to the address below.",
  friendApplyReview: "Once you've sent the email, wait for approval.",
  aboutPage: "About",
  categories: "About categories",
  aboutMe: "About me",
  portfolio: "Portfolio",
  openSource: "Open source",
  projectXigua: "A personal homepage and Markdown blog built with Vue and Python.",
  projectProgress: "A local dashboard for goals, countdowns, and HTTP metrics.",
  projectBiliServer: "Run Bili CC on a NAS or Linux server to extract Bilibili subtitles from the web, Chrome, and Android.",
  projectVoiceAnimator: "Animate a PNG avatar with your voice and display live captions in speech bubbles.",
  projectGptch: "Search Chinese communities and read posts or Bilibili captions in an MCP client.",
  projectBiliExtractor: "Copy subtitles or download an SRT from a Bilibili video link on your computer.",
  projectPhotoIntelligence: "Index NAS photos in read-only mode and review duplicates and visually similar photos.",
  projectAutotype: "Product and policy site for AutoType, a local-first typing simulator for Windows.",
  projectAutoclip: "Find scene cuts with OpenCV and export the resulting video clips with FFmpeg.",
  projectOpenclaw: "A Windows desktop prototype for viewing and controlling a local OpenClaw gateway.",
  research: "Research",
  researchEmpty: "No research notes published yet.",
  contact: "Contact",
  contactCorvallis: "Corvallis · Pacific Time",
  contactBeijing: "Beijing Time",
  contactEmail: "Personal email",
  contactCopyQq: "Copy QQ number 3464799824",
  loading: "Loading Facet",
  loadingProgress: "About page loading progress",
  paperTitle: "Real-time glass, in five terms.",
  iridescence: "Iridescence",
  iridescenceText: "Thin layers reflect different colors as the viewing angle changes. A coating turns a passing highlight into a shifting spectrum.",
  refraction: "Index of refraction",
  refractionText: "The ratio that describes how much light slows in a material. It determines how sharply a ray bends at the glass surface.",
  dispersion: "Dispersion",
  dispersionText: "The index of refraction varies by wavelength, separating a white ray into colors.",
  transmission: "Transmission",
  transmissionText: "Light that passes through the material. Tint and thickness shape how much reaches the other side.",
  roughness: "Roughness",
  roughnessText: "Tiny surface variations spread the light, softening sharp reflections into a broad highlight.",
  friendSiteB: "Site B",
  friendSiteC: "Site C",
  friendSiteD: "Site D",
  friendSiteE: "Site E",
  storyNavigation: "About me chapters",
  storyProfile: "Profile",
  storyThoughts: "Thoughts",
  storyExperience: "Experience",
  storyWebsite: "Website",
  storyPortrait: "XiGua’s virtual character",
  storyIntro: "I’m XiGua, also known as XiGua Jun and Larry Chancen.",
  storySchool: "I’m a computer science undergraduate at Oregon State University.",
  storyBio: "My interests reach well beyond my major. I enjoy computing, illustration, video editing, music production and digital art. I use agents to turn some of my more unlikely ideas into real projects ;D",
  storyMotto: "Technology is a tool, art is expression, and curiosity is where it all begins.",
  storyProfileTitle: "Profile",
  storyEducation: "Education",
  storyDegree: "Computer Science Undergraduate",
  storyBased: "Based in",
  storyTime: "Pacific Time",
  storyMap: "Open interactive map",
  storyMapLink: "View on OpenStreetMap",
  storyInterests: "Interests",
  storyOpenSource: "Open source software",
  storyAI: "Artificial intelligence",
  storyDigitalArt: "Digital art",
  storyHardware: "Computer hardware",
  storyMusic: "Music production",
  storyVFX: "Visual effects",
  storyEditing: "Video editing",
  storyDrawing: "Illustration",
  storyModeling: "3D modeling",
  storyAutomation: "Automation",
  storyThoughtIntro: "Most of my interests begin with something unexpected, a passing idea, or a simple need.",
  storyThoughtTools: "I value the freedom of open source and enjoy recombining existing technologies, tools, and resources into something that works for me.",
  storyThoughtLearn: "I’d rather discover a new field while building something I care about.",
  storyExperienceTitle: "Experience & Achievements",
  storyCreator: "I run social media accounts with an established audience and continue to create content.",
  storyUSCC: "Ranked 19th nationwide.",
  storyDubHacks: "I worked on Guardian Care, a wearable health-monitoring project, building hardware and contributing to the software.",
  storyWebsiteIntro: "Home began with a simple question.",
  storyWebsiteQuestion: "Why couldn’t I have an internet homepage of my own?",
  storyWebsiteGrowth: "It grew from a browser start page into a place for my projects, ideas, and experiments. It keeps changing as my interests do.",
  storyBye: "See you next time.",
  portfolioZones: "Portfolio exhibitions",
  portfolioCoverTitle: "XiGua’s Work",
  portfolioExplore: "Browse artwork",
  portfolioImages: "Images",
  portfolioVideos: "Video",
  portfolioMore: "More",
  portfolioCanvas: "Select an image to open the grid, then select again to view. Arrow keys and Enter also work.",
  portfolioImageTitle: "Image exhibition",
  portfolioBackToGlobe: "← Back to globe",
  portfolioFlip: "Flip card",
  portfolioHint: "Open an artwork to see both sides. Use the arrow keys to browse.",
  portfolioDoubleSided: "Two-sided",
  portfolioFront: "Front",
  portfolioReverse: "Reverse",
  portfolioPrevious: "← Previous",
  portfolioNext: "Next →",
  portfolioPreviewError: "Preview unavailable",
  portfolioFullError: "Full image unavailable",
  portfolioRetry: "Try again",
  portfolioLoading: "Loading artwork",
  portfolioLoadError: "Artwork could not load.",
  portfolioVideoTitle: "Video exhibition",
  portfolioVideoEmpty: "Videos to come",
  portfolioMoreTitle: "Other exhibitions",
  portfolioMoreEmpty: "Space for future work",
  settings: "Settings",
  close: "Close",
  glassMaterial: "Glass material",
  liteMode: "Low performance mode",
  modeOff: "Off",
  modeOn: "On",
  liteHelp: "Use 2D motion instead of real-time 3D",
  liteMaterial: "Use the sliders to preview the flat finish.",
  language: "Language",
};

const storageKey = "xigua-facet-language";
const text = [...document.querySelectorAll("[data-i18n]")].map(node =>
  [node, node.dataset.i18n, node.textContent]);
const labels = [...document.querySelectorAll("[data-i18n-label]")].map(node =>
  [node, node.dataset.i18nLabel, node.getAttribute("aria-label")]);
const alternatives = [...document.querySelectorAll("[data-i18n-alt]")].map(node =>
  [node, node.dataset.i18nAlt, node.getAttribute("alt")]);

// Bind controls created after the initial document scan, once per node.
export function bindText(node, key, chinese) {
  node.dataset.i18n = key;
  text.push([node, key, chinese]);
  node.textContent = document.documentElement.lang === "en" ? english[key] : chinese;
}

export function savedLanguage() {
  try {
    return localStorage.getItem(storageKey) === "en" ? "en" : "zh-CN";
  } catch {
    return "zh-CN";
  }
}

export function applyLanguage(language) {
  const isEnglish = language === "en";
  document.documentElement.lang = language;
  document.title = isEnglish ? "About · XiGua" : "关于 · XiGua";
  for (const [node, key, chinese] of text) node.textContent = isEnglish ? english[key] : chinese;
  for (const [node, key, chinese] of labels) node.setAttribute("aria-label", isEnglish ? english[key] : chinese);
  for (const [node, key, chinese] of alternatives) node.setAttribute("alt", isEnglish ? english[key] : chinese);
  try { localStorage.setItem(storageKey, language); } catch { /* Keep this document's selection. */ }
}
