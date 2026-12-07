/* WOTO connection settings. See SETUP.md.
   Leave all three empty to keep data in this browser only.
   These three values are not secrets: the database only answers someone who also has
   the office code and a password. NEVER put the service_role / secret key here. */
window.WOTO_CLOUD = {
  url: 'https://zfertpgfiaymrembarsf.supabase.co',     // Supabase > Project Settings > API: Project URL, e.g. https://abcdefgh.supabase.co
  key: 'sb_publishable_B3HqsjbjDywE1A1Zj1dLyw_WFjlbTba',     // the "anon" or "publishable" key
  bridge: 'wotoworksformechanicalworks'   // the Google Apps Script web app address, ending in /exec
};
