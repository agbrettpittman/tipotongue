// Releases set APP_VERSION. Android only installs an update over the existing app if versionCode
// increases, so it comes from the version: 0.2.6 → 206. Minor and patch stay below 100.
const versionCode = (version) => {
  const [major, minor, patch] = version.split('.').map((n) => parseInt(n, 10));
  return major * 10000 + minor * 100 + patch || 1;
};

module.exports = ({ config }) => {
  const version = process.env.APP_VERSION || config.version;
  return {
    ...config,
    version,
    android: { ...config.android, versionCode: versionCode(version) },
    plugins: [...(config.plugins ?? []), './plugins/withReleaseSigning'],
  };
};
