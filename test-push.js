const { existsSync, readFileSync } = require("fs");
const { resolve } = require("path");
const { cert, getApps, initializeApp } = require("firebase-admin/app");
const { getMessaging } = require("firebase-admin/messaging");

const token = process.argv[2];
const title = process.argv[3] || "IPA";
const body = process.argv[4] || "Test notification from the backend terminal.";

function accountPath() {
  const configured = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
  if (configured && configured.trim()) return resolve(configured.trim());
  return resolve(process.cwd(), "serviceAccountKey.json");
}

async function main() {
  if (!token || token === "YOUR_DEVICE_TOKEN_HERE") {
    console.error(
      "Usage: npm run push:send -- <device-token> [title] [body]",
    );
    process.exit(1);
  }

  const file = accountPath();
  if (!existsSync(file)) {
    console.error(`Firebase service account not found at ${file}`);
    console.error(
      "Download it from Firebase Console → Project settings → Service accounts → Generate new private key.",
    );
    console.error("Save it as serviceAccountKey.json in the backend folder. Do not commit it.");
    process.exit(1);
  }

  if (getApps().length === 0) {
    initializeApp({
      credential: cert(JSON.parse(readFileSync(file, "utf8"))),
    });
  }

  const id = await getMessaging().send({
    token,
    notification: { title, body },
    data: { route: "/home", test: "true" },
  });
  console.log(`Push sent: ${id}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
