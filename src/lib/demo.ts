/**
 * Demo accounts created by `npm run seed`. All data is fictional and uses the
 * reserved example.com domain. Shown on the login screen so visitors can try
 * the app without signing up.
 */
export const DEMO_PASSWORD = "parley-demo-2026";

export const DEMO_ACCOUNTS = {
  user: { email: "demo@example.com", label: "Demo user", name: "Alex Rivera" },
  /** A second account so visitors can open two windows and watch messages arrive live. */
  friend: { email: "maya@example.com", label: "Second user", name: "Maya Chen" },
  admin: { email: "admin@example.com", label: "Admin", name: "Jordan Admin" },
} as const;

export type DemoAccountKey = keyof typeof DEMO_ACCOUNTS;
