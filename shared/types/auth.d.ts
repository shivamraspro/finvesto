declare module '#auth-utils' {
  interface User {
    /** Kite client ID, e.g. AB1234. */
    userId: string
    userName: string
    shortName: string
  }

  interface UserSession {
    loggedInAt: string
    /** When Kite will invalidate the access token (next 06:00 IST). */
    expiresAt: string
  }

  interface SecureSessionData {
    accessToken: string
  }
}

export {}
