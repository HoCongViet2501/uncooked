import { createFileRoute } from "@tanstack/react-router";
import { useServices } from "../app/services";
import { useI18n } from "../i18n/I18nProvider";
import { LoginForm } from "../pages/LoginForm";

function Login() {
  const { supabase, config } = useServices();
  const { locale } = useI18n();
  const redirectTo = `${window.location.origin}/app`;
  return (
    <LoginForm
      providers={config.authProviders}
      onSendLink={async (email) => {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: {
            emailRedirectTo: redirectTo,
            // Hints for the sign-up trigger; validated there and confirmed at /setup (PROF-02).
            data: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, locale },
          },
        });
        if (error) throw error;
      }}
      onOAuth={async (provider) => {
        const { error } = await supabase.auth.signInWithOAuth({
          provider,
          options: { redirectTo },
        });
        if (error) throw error;
      }}
    />
  );
}

export const Route = createFileRoute("/login")({ component: Login });
