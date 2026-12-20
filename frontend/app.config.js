// Completa o app.json. Notificações no Android passam pelo Firebase (FCM): o arquivo
// google-services.json vem do console do Firebase (projeto do app tech.shiftmatch.app).
// Enquanto ele não existir, o app é gerado normalmente, só que sem notificações no Android.
const fs = require("fs");
const path = require("path");

module.exports = ({ config }) => {
  if (fs.existsSync(path.join(__dirname, "google-services.json"))) {
    config.android = { ...config.android, googleServicesFile: "./google-services.json" };
  }
  return config;
};
