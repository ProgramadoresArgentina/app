const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Allow Metro to bundle .wasm files (needed by expo-sqlite web worker)
config.resolver.assetExts.push("wasm", "webm");

module.exports = config;
