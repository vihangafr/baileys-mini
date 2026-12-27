let cached
module.exports = () => (cached ??= import('./dist/index.mjs'))
