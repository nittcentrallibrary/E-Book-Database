/*
  Optional anonymous analytics configuration.
  Keep enabled:false until the library creates its own Supabase project
  and applies supabase-setup.sql. Never put a service_role key here.
*/
window.PORTAL_CONFIG = {
  analytics: {
    enabled: false,
    supabaseUrl: "",
    supabaseAnonKey: ""
  }
};
