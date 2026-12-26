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
  "onboarding.goal.reviewTitle": "Review the goal",
  "onboarding.goal.reviewHint":
    "The AI can misread. The roadmap and every task build on this. Fix what is wrong.",
  "onboarding.goal.reviewRoadmap":
    "Saving removes the roadmap and the placement test. Both have to be done again.",
  "onboarding.goal.field.statement": "Goal",
  "onboarding.goal.field.metric": "Measured by",
  "onboarding.goal.field.target": "Target",
  "onboarding.goal.field.deadline": "Deadline",
  "onboarding.goal.field.assumptions": "Assumptions (one per line, at most {count})",
  "onboarding.goal.assumptionsLimit": "At most {count} lines of {chars} characters.",
  "onboarding.goal.confirm": "Confirm the goal",
  "onboarding.goal.rewrite": "Start over",
  "onboarding.goal.keep": "Keep it, go to sources",
  "onboarding.goal.error.GOAL_INCOMPLETE": "Goal, measure and target cannot be empty.",
  "onboarding.sources.title": "Sources and roadmap",
  "onboarding.sources.hint": "The roadmap needs every source first.",
  "onboarding.sources.editGoal": "Edit the goal",
  "onboarding.sources.verified": "Verified: {name}",
  "onboarding.sources.leetcode.title": "LeetCode account",
  "onboarding.sources.leetcode.username": "LeetCode username",
  "onboarding.sources.leetcode.start": "Get a code",
  "onboarding.sources.leetcode.code":
    "Paste this code into the summary (About Me) of {name}, save it, then check:",
  "onboarding.sources.leetcode.open": "Open the LeetCode profile editor",
  "onboarding.sources.leetcode.verify": "Check the code",
  "onboarding.sources.leetcode.after": "The code can be removed once verified.",
  "onboarding.sources.leetcode.change": "Use another account",
  "onboarding.sources.github.title": "GitHub account",
  "onboarding.sources.github.connect": "Connect GitHub",
  "onboarding.sources.github.disabled": "GitHub is not enabled on this server.",
  "onboarding.sources.github.repo": "Notes repo (public, owner/name)",
  "onboarding.sources.github.repoHint": "A task counts only with a commit in this repo.",
  "onboarding.sources.github.saveRepo": "Save the repo",
  "onboarding.sources.materials.title": "Study material",
  "onboarding.sources.materials.hint":
    "PDF with a text layer (not a scan), up to {mb} MB and {pages} pages. At most {count} files.",
  "onboarding.sources.materials.aiNotice":
    "The file's text is sent to a free tier AI provider (Google Gemini or OpenRouter), which may use or review it. Do not upload private documents.",
  "onboarding.sources.materials.file": "PDF file",
  "onboarding.sources.materials.name": "Title",
  "onboarding.sources.materials.domains":
    "Sites needed while studying (optional, separated by commas, at most {count})",
  "onboarding.sources.materials.upload": "Upload and read",
  "onboarding.sources.materials.busy": "Reading the document. This can take up to a minute.",
  "onboarding.sources.materials.outlined": "{chapters} chapters, {pages} pages",
  "onboarding.sources.materials.pending": "Not read yet.",
  "onboarding.sources.materials.retry": "Read again",
  "onboarding.sources.materials.remove": "Remove",
  "onboarding.sources.roadmap.title": "Roadmap",
  "onboarding.sources.roadmap.missing": "Still missing: {items}.",
  "onboarding.sources.roadmap.build": "Build the roadmap",
  "onboarding.sources.roadmap.rebuild": "Build again",
  "onboarding.sources.roadmap.busy": "Building. This can take up to a minute.",
  "onboarding.sources.roadmap.week": "Week {from}",
  "onboarding.sources.roadmap.weeks": "Weeks {from}–{to}",
  "onboarding.sources.next": "Take the placement test",
  "onboarding.sources.result": "See the placement result",
  "onboarding.sources.need.leetcode": "LeetCode account",
  "onboarding.sources.need.github": "GitHub account",
  "onboarding.sources.need.codeforces": "Codeforces account",
  "onboarding.sources.need.repo": "notes repo",
  "onboarding.sources.need.materials": "a document that has been read",
  "onboarding.sources.error.INVALID_BODY": "The input is not in the right format.",
  "onboarding.sources.error.LEETCODE_USER_NOT_FOUND": "LeetCode has no such user.",
  "onboarding.sources.error.LEETCODE_UNAVAILABLE":
    "LeetCode is not answering. Try again in a few minutes.",
  "onboarding.sources.error.CODE_NOT_FOUND":
    "The code is not in the profile yet. Save the profile, wait a minute, then check again.",
  "onboarding.sources.error.GITHUB_NOT_LINKED": "The GitHub account is not linked yet.",
  "onboarding.sources.error.GITHUB_LINK_FAILED":
    "GitHub could not be linked. That account may already belong to another user.",
  "onboarding.sources.error.GITHUB_UNAVAILABLE":
    "GitHub is not answering. Try again in a few minutes.",
  "onboarding.sources.error.REPO_NOT_FOUND": "The repo does not exist or is not public.",
  "onboarding.sources.error.MATERIAL_TOO_LARGE": "The file is over {mb} MB.",
  "onboarding.sources.error.TOO_MANY_MATERIALS":
    "There are {count} files already. Remove one first.",
  "onboarding.sources.error.MATERIAL_NOT_UPLOADED":
    "The file was not uploaded. Remove it and upload again.",
  "onboarding.sources.error.MATERIAL_UNREADABLE":
    "The file cannot be read. It is damaged or has a password.",
  "onboarding.sources.error.MATERIAL_TOO_LONG": "The file has more than {pages} pages. Split it.",
  "onboarding.sources.error.MATERIAL_NO_TEXT":
    "The file has images but no text. A PDF with text is needed.",
  "onboarding.sources.error.SOURCES_INCOMPLETE": "A source is still missing.",
  "onboarding.sources.error.DEADLINE_PASSED":
    "The goal's deadline has passed. Edit the goal first.",
  "onboarding.sources.error.DRAFT_CHANGED": "The goal or the material just changed. Build again.",
  "onboarding.sources.error.AI_UNAVAILABLE": "The AI is overloaded. Try again in a few minutes.",
  "onboarding.sources.error.UNKNOWN": "Something went wrong. Try again.",
  "onboarding.placement.title": "Placement test",
  "onboarding.placement.back": "Back to sources and roadmap",
  "onboarding.placement.quizIntro":
    "{questions} multiple-choice questions, {minutes} minutes in total. The clock starts when the questions appear. Time up means handed in.",
  "onboarding.placement.leetcodeIntro":
    "One easy LeetCode problem, {minutes} minutes. The clock starts when the problem appears. The level comes from the solved problems of the account. Miss this one and it drops by one.",
  "onboarding.placement.honest":
    "Leave blank what you do not know. Guessing only makes later tasks the wrong difficulty.",
  "onboarding.placement.start": "Start",
  "onboarding.placement.busy": "Writing the questions. This can take up to a minute.",
  "onboarding.placement.left": "Time left",
  "onboarding.placement.timeUp": "Time is up.",
  "onboarding.placement.blank": "{count} questions still blank",
  "onboarding.placement.submit": "Hand in",
  "onboarding.placement.problemHint":
    "Submit on LeetCode with the verified account. It has to be Accepted before time runs out.",
  "onboarding.placement.giveUp": "I cannot solve it",
  "onboarding.placement.check": "Accepted, check it",
  "onboarding.placement.finish": "Close the test",
  "onboarding.placement.level": "Level: {level}",
  "onboarding.placement.level.beginner": "Beginner",
  "onboarding.placement.level.intermediate": "Intermediate",
  "onboarding.placement.level.advanced": "Advanced",
  "onboarding.placement.score": "{correct}/{total} correct.",
  "onboarding.placement.solved": "Solved: {easy} easy, {medium} medium, {hard} hard.",
  "onboarding.placement.inTime": "Test problem: solved in time.",
  "onboarding.placement.notInTime": "Test problem: not solved in time.",
  "onboarding.placement.weak": "Weak areas:",
  "onboarding.placement.next": "The next step (time windows) is being built.",
  "onboarding.placement.error.PLACEMENT_EXPIRED":
    "Too late, the test was not accepted. Start again with new questions.",
  "onboarding.placement.error.PLACEMENT_CHANGED": "This test was replaced. Take the one shown now.",
  "onboarding.placement.error.NOT_SOLVED_YET":
    "No Accepted submission for this problem yet. If you just submitted, wait a minute and check again.",
  "onboarding.placement.error.DRAFT_CHANGED": "The goal or a source just changed. Start again.",
  "onboarding.placement.error.LEETCODE_USER_NOT_FOUND": "LeetCode no longer has this account.",
  "onboarding.placement.error.LEETCODE_UNAVAILABLE":
    "LeetCode does not answer. Try again in a few minutes.",
  "onboarding.placement.error.AI_UNAVAILABLE": "The AI is overloaded. Try again in a few minutes.",
  "onboarding.placement.error.UNKNOWN": "Something went wrong. Try again.",
};
