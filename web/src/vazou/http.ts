/**
 * Every request of this page. No cookie, no referrer and nothing kept in the
 * browser cache, since one address carries the e-mail.
 */
export const PRIVATE: RequestInit = {
  cache: "no-store",
  credentials: "omit",
  referrerPolicy: "no-referrer",
}
