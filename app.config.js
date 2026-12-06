// CI sets APP_VERSION from the git tag and ANDROID_VERSION_CODE from the run number;
// Android only installs an update over the existing app if versionCode increases.
module.exports = ({ config }) => ({
  ...config,
  version: process.env.APP_VERSION || config.version,
  android: {
    ...config.android,
    versionCode: Number(process.env.ANDROID_VERSION_CODE || config.android?.versionCode || 1),
  },
  plugins: [...(config.plugins ?? []), './plugins/withReleaseSigning'],
});
