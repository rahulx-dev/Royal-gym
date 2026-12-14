import appConfig from '../../app.json';

/**
 * Single source of truth for the app version displayed in Settings and diagnostics.
 */
export const APP_VERSION: string = appConfig.expo.version;
