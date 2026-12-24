// Settings built into the web app.

/**
 * The family's server on Google Drive (Apps Script web app, see server/HUONG-DAN.md). With it
 * built in, relatives only type the key. Knowing the address is not enough to read anything:
 * every request needs the view or edit key.
 */
export const SYNC_URL = "https://script.google.com/macros/s/AKfycbxifqGoMoDW9mE3d1U557rs8lh_s6Qe1UMX3onzCY6-Rmkb2tvfqO4GgOkAkf9QNvSW/exec";

/** Where this web app is published; put in the invitations for iPhone and iPad users. */
export const WEB_URL = "https://nguyenlt1506.github.io/gia-pha-web/";

export const VERSION_NAME = "1.2";

/** Set by webapp-tools/stamp-version.mjs when publishing. */
export const BUILD = "b949fa536742";
