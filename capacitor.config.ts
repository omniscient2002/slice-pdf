import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.likhith.slicepdf',
  appName: 'Slice PDF Studio',
  webDir: 'dist',
  android: {
    // Debug flags intentionally disabled for release builds.
    // Re-enable locally only via `npx cap run android --livereload` if needed.
  },
  plugins: {
    Camera: {
      androidPermissions: ['CAMERA'],
    },
    Filesystem: {
      androidRequestLegacyExternalStorage: false,
    },
  },
};

export default config;
