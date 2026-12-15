// The accounts that the demo data creates (see server/seed/demo.ts). They only
// work while demo mode is on, so a site that once ran demo mode is safe after
// it is switched off.
const DEMO_USER_EMAILS = new Set([
  'owner@demo.com',
  'admin@demo.com',
  'customer@demo.com',
  'rahul@demo.com',
  'sara@demo.com',
  'partner@demo.com',
  'partner2@demo.com',
  'partner3@demo.com',
  'newpartner@demo.com',
  'rider@demo.com',
  'rider2@demo.com',
  'newrider@demo.com',
]);

export function isDemoEmail(email: string): boolean {
  return DEMO_USER_EMAILS.has(email.trim().toLowerCase());
}
