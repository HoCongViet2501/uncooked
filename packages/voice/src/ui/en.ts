import type { UiKey } from "./vi";

// English UI strings; same keys and placeholders as vi.ts (checked by tests).
export const en: Record<UiKey, string> = {
  "common.loading": "Loading…",
  "common.error": "Something went wrong. Try again.",
  "common.retry": "Try again",
  "locale.vi": "Tiếng Việt",
  "locale.en": "English",
  "nav.language": "Language",
  "nav.signOut": "Sign out",

  "gate.title": "{app}. Not a motivation app.",
  "gate.body":
    "You sign a contract: a goal, time windows, a blocklist. During your windows, entertainment sites are locked. {chef} assigns the work and counts it done only with proof. Unfinished work becomes debt. While you owe, entertainment stays locked all day.",
  "gate.age": "For people aged 18 and over.",
  "gate.cta": "Enter the kitchen",
  "gate.signedIn": "Continue",

  "login.title": "Sign in",
  "login.emailLabel": "Email",
  "login.emailPlaceholder": "you@example.com",
  "login.sendLink": "Send sign-in link",
  "login.linkSent": "Link sent to {email}. Open it in this same browser.",
  "login.or": "or",
  "login.github": "Continue with GitHub",
  "login.google": "Continue with Google",
  "login.error": "Could not send the link. Check the address or try again in a few minutes.",

  "setup.title": "Entry",
  "setup.ageLabel": "I am 18 or older.",
  "setup.ageHint": "This confirmation cannot be withdrawn.",
  "setup.timezoneLabel": "Time zone",
  "setup.timezoneHint":
    "The day settles at 00:00 in this zone. Once you sign a contract, a change waits until the day ends.",
  "setup.save": "Save",
  "setup.error.AGE_NOT_CONFIRMED": "You must confirm you are 18 or older.",
  "setup.error.INVALID_TIMEZONE": "That time zone is not valid.",
  "setup.error.TZ_CHANGE_REQUIRES_REQUEST":
    "You have a contract. Change the time zone from the contract page.",

  "app.home.title": "Today",
  "app.home.noContract": "No contract yet. No orders.",

  "onboarding.pick.title": "Choose a track",
  "onboarding.pick.hint":
    "Each track assigns and checks work its own way. Switching tracks restarts onboarding.",
  "onboarding.pick.current": "Selected",
  "onboarding.goal.title": "Goal",
  "onboarding.goal.label": "What do you want to reach, and by when?",
  "onboarding.goal.examples": "For example:",
  "onboarding.goal.submit": "Normalise",
  "onboarding.goal.aiNotice":
    "Your goal is sent to a free tier AI provider (Google Gemini or OpenRouter), which may use or review the content. Do not include sensitive personal details.",
  "onboarding.goal.back": "Change track",
  "onboarding.goal.questions": "{chef} needs more facts:",
  "onboarding.goal.accepted": "Goal set:",
  "onboarding.goal.deadline": "Deadline: {date}",
  "onboarding.goal.next": "The next step (sources and roadmap) is being built.",
  "onboarding.goal.error.DEADLINE_TOO_SOON":
    "The deadline must be at least {days} days from today.",
  "onboarding.goal.error.DEADLINE_TOO_FAR":
    "The deadline cannot be more than {days} days from today.",
  "onboarding.goal.error.INVALID_DEADLINE":
    "The deadline is not a valid date. State the date clearly.",
  "onboarding.goal.error.CLARIFY_LIMIT":
    "Asked back {rounds} rounds already. Rewrite the goal more clearly.",
  "onboarding.goal.error.AI_UNAVAILABLE": "The AI is overloaded. Try again in a few minutes.",
  "onboarding.goal.error.UNKNOWN": "Something went wrong. Try again.",
};
