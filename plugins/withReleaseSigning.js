// Signs release builds with the keystore named by ANDROID_KEYSTORE_PATH (set in CI).
// Without it, release builds fall back to the debug key so local builds still work.
const { withAppBuildGradle } = require('expo/config-plugins');

const SIGNING_BLOCK = `signingConfigs {
        release {
            if (System.getenv("ANDROID_KEYSTORE_PATH")) {
                storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let gradle = cfg.modResults.contents;
    if (gradle.includes('ANDROID_KEYSTORE_PATH')) return cfg;

    const releaseSigning = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
    if (!releaseSigning.test(gradle) || !/signingConfigs\s*\{/.test(gradle)) {
      throw new Error('withReleaseSigning: app/build.gradle layout not recognized');
    }
    gradle = gradle.replace(
      releaseSigning,
      '$1signingConfig System.getenv("ANDROID_KEYSTORE_PATH") ? signingConfigs.release : signingConfigs.debug',
    );
    gradle = gradle.replace(/signingConfigs\s*\{/, SIGNING_BLOCK);
    cfg.modResults.contents = gradle;
    return cfg;
  });
};
