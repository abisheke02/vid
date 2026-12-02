const { Config } = require("@remotion/cli/config");

// Points Remotion's built-in "Assets" panel (and its own local dev-server
// static serving) directly at this project's real assets/ folder, instead of
// the Remotion-default ./public -- so videos/images placed in assets/ (the
// same folder the Manager app uploads into) show up for browsing/picking
// inside Remotion Studio without needing to be copied or symlinked anywhere.
//
// NOTE: must be a plain relative string, NOT path.join(__dirname, ...).
// Remotion evaluates this config file in a context where __dirname resolves
// to its own internal package directory (node_modules/@remotion/cli/dist),
// not this file's real location -- a plain string is resolved correctly
// downstream against the actual project root instead.
Config.setPublicDir("./assets");
