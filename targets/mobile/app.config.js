// extra.eas.projectId is in app.json — public, not a secret. The owner is the org account, read from
// EXPO_OWNER (set in CI / EAS); absent in local runs, so no personal account is ever committed.
// Set extra.eas.projectId in app.json after creating the project on expo.dev.
module.exports = function appConfig({ config }) {
  return {
    ...config,
    ...(process.env.EXPO_OWNER ? { owner: process.env.EXPO_OWNER } : {}),
    android: {
      ...config.android,
      ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
    },
  };
};
