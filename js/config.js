// Deploy-time config. The placeholders are replaced when the backend project exists.
// Until then the app runs in local demo mode (no server) so the design can be previewed.
window.APP_CONFIG = {
  SUPABASE_URL: "https://asualtaszqeewpwxqgnr.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzdWFsdGFzenFlZXdwd3hxZ25yIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MTc0MjUsImV4cCI6MjExMTM5MzQyNX0.gnWncmuBYAJSkxbcJJx88p6EmhTnCzp-ahO4B7YtZTo",
  ADMIN_EMAIL: "karmagar314@gmail.com",
  BUCKET: "company-files",
  // Brand is chosen by the owner; keep it here only, never hardcoded elsewhere.
  BRAND: { ar: "خزنة", en: "Khazna" }
};
