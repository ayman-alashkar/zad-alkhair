import { appState } from "./app-state.mjs";
import { BOOK_ICON, TG_ICON, appConfirm, appCopyFallback, closeLayer, modal, rule, toast } from "./ui.mjs";
import { GROUP_SEND_TIMEOUT, edge, onDeviceNotRecognised, postJSON, requestError, rpc } from "./api.mjs";
import { activeKhatmahForget, activeKhatmahGet, activeKhatmahSet, cleanKhatmahCode, hashCode, linkFor, mineByPublicId, mineForget, mineGet, minePruneMissing, mineRemember, zkReplaceHash } from "./session.mjs";
import { enqueueEdge, flushOutbox, outboxWake } from "./notification-outbox.mjs";
import { cKey, deviceId, isOrganizer, memberOf, orgCode, vKey } from "./identity.mjs";
import { BOT_USERNAME, SUPABASE_KEY, SUPABASE_URL } from "./config.mjs";
import "./install.mjs";
import { readerLink } from "./reader-links.mjs";
import { JUZ, MOTIV } from "./content.mjs";
import { AR, MONTHS, WEEKDAYS, ar, araNorm, dayWord, daysLeft, esc, fmtClockG, fmtClockH, fmtG, fmtH, fmtTime, hourOptions, isoParts, keyOf, norm, plusDays, todayISO } from "./format.mjs";
import { KUNYA, NEAR, coreTokens, jaro, jw, nameScore, similarTo, tokensOf } from "./name-matching.mjs";
import { ZA_LISTS, ZA_TEXT } from "./adhkar-data.mjs";
import { zuDeviceId, zuPackFresh, zuPlatform, zuSurface, zuTrackAudio } from "../shared/usage.mjs";
import { JUZ_PAGES, SURAH_NAMES, SURAH_START_PAGES, surahForPage } from "./quran-map.mjs";
import { PT_NAMES, PT_ORDER, arCount, arDur, dateISOInZone, onPrayerSettingsChange, ptCurrent, ptFmt, ptGet, ptName, ptNext, ptReady, ptSetupDialog, ptTimes } from "./prayer.mjs";
import { onDatesChange, zpHijriLong, zpRender, zpReset, zpTick, zpTodayNoon } from "./prayer-screen.mjs";
import { deadlineDialog, zLoop, zTick } from "./khatmah-deadline.mjs";
import { goHome, loadViewer, redeemLoginLink, storeMemberships, takeLoginToken } from "./account.mjs";
import { linkTelegram, openBot, resumeTgLogin, startLinking, tgLogin } from "./telegram.mjs";
import { askSimilar, doSignIn, khatmahStateSaved, refresh } from "./state-sync.mjs";
import { ZW_BIG, ZW_GOAL, zfFriday, zfKahfRender, zwClose, zwDayKey, zwIsOpen, zwLoad, zwOpen } from "./friday-wird.mjs";
import { zaBack, zaCardRender, zaIsOpen, zaOnWirdClose, zaOpen } from "./adhkar.mjs";
import { closeTopMenu, render, toggleTopMenu } from "./views.mjs";
import { loadPublicKhatmahs } from "./dialogs.mjs";
import { helpDialog } from "./organizer.mjs";
import { act, handleTopMenuClick } from "./actions.mjs";
import { ZT_JUZ_PROGRESS, ztJuzOrder, ztReadJson } from "./reading-progress.mjs";
import { registerLegacy } from "./legacy-hooks.mjs";

/* ما تحتاجه الوحدات من الأقسام القديمة الملصقة أدناه (legacy-hooks.mjs). */
registerLegacy({ boot, zkArmRootGuard, zkCountSurface });














/* @include live-sync.js */





/* @include today.js */

/* @include bootstrap.js */
