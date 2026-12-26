import { RULES } from "./rules";

/** Rules-spec §22. */
export const EXTENSION = {
  MAX_DEVICES: 10,
  SYNC_MIN: RULES.HEARTBEAT_INTERVAL_MIN,
  /** A browser that was not heard from for longer does not count as having the extension (ONB-16). */
  SEEN_MIN: RULES.HEARTBEAT_GAP_VIOLATION_MIN,
  /** How far ahead a snapshot reaches, so that no network is no way out (EXT-04). */
  OFFLINE_HOURS: 48,
  /** The same site opened again within this time is one off-task visit (SIG-03). */
  OFFTASK_REPEAT_MIN: 5,
  /** Any two visits within this time are one: some sites send the browser on to another name. */
  OFFTASK_TRIP_SEC: 30,
  /** Visits that wait for the network, and that one sync may bring (SIG-04). */
  OFFTASK_BATCH: 20,
  /** How long after a verdict or the end of a session a notice still makes sense (SIG-08). */
  NOTICE_FRESH_MIN: 30,
  /** The same for the end of a day: the browser is often closed at that time. */
  DAY_NOTICE_HOURS: 12,
} as const;

/** Hosts where users sign in: always open, as is the app itself (ENF-15, plan §8). */
export const SIGN_IN_HOSTS = ["github.com", "accounts.google.com"] as const;

/**
 * The public half of a key pair: it gives the unpacked extension the same id on every machine.
 * It is no secret; nobody has the private half. The web store gives its own id (M15).
 */
export const EXTENSION_KEY =
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAsrUgZpObVPeRRAFEmN/i6Ifzdyn2dIOiLGWEt1V1hrwMGF6H8S1y21P0J59eiiWBI2rr1kr0WXiviFueE0nq4RpSXxaG2gePCANTMEE/iYvchn4KkRUVIlz4XX0xuKmRtFaTNyMBLxPFjmPDTRbQrE0rUGdmRI1zJSx9nWCg07ACerdW2jFMLrdXGPnuzN5uhFy1R1RO1fRKXukeR5UGTW2/gAfQ+iy4Th8kfBRTF1dlfDmREXg/clQt53DWg/DHm8tNDYVw0FDJg+gRQ10tjLbtBRUKQj89rt/WwJqCWxoc1zXMhmbbLFntpMROU/b4CStg8UQML+myl5g2cyhbswIDAQAB";
/** The id that Chrome derives from EXTENSION_KEY. */
export const EXTENSION_ID = "ngaobjcfdfempklcbgkpcdffaebhajcm";
