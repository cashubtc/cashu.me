import { boot } from "quasar/wrappers";
import { watch } from "vue";
import { createI18n } from "vue-i18n";
import messages from "src/i18n";

// Get stored locale from localStorage or fallback to browser language or en-US
const storedLocale =
  localStorage.getItem("cashu.language") || navigator.language || "en-US";

export const i18n = createI18n({
  locale: storedLocale,
  fallbackLocale: "en-US",
  globalInjection: true,
  messages,
});

export default boot(async ({ app }) => {
  app.use(i18n);
  // Marks Hindi and Marathi for the letter-spacing rule in app.scss
  watch(
    () => i18n.global.locale,
    (locale) =>
      document.documentElement.toggleAttribute(
        "data-devanagari",
        /^(hi|mr)/.test(locale)
      ),
    { immediate: true }
  );
});
