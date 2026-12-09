// One-shot marker consumed by the welcome dialog that offers the switch to a
// business account. Signup now asks client-or-business up front, so this is
// only set when a business signup created the profile but the business flip
// (category + address) failed: the dialog lets them retry on their new page.
const WELCOME_KEY = "nandzz:welcome-account-type";

export function markWelcomePending() {
  try {
    localStorage.setItem(WELCOME_KEY, "1");
  } catch {}
}

/** Returns true once if a fresh signup is pending its welcome, and clears it. */
export function consumeWelcomePending(): boolean {
  try {
    if (localStorage.getItem(WELCOME_KEY) !== "1") return false;
    localStorage.removeItem(WELCOME_KEY);
    return true;
  } catch {
    return false;
  }
}
