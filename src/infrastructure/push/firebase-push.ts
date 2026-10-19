import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";

export function firebaseServiceAccountPath(): string {
  const configured = process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim();
  if (configured) return resolve(configured);
  return resolve(process.cwd(), "serviceAccountKey.json");
}

export function initFirebasePush(): boolean {
  if (getApps().length > 0) return true;
  const file = firebaseServiceAccountPath();
  if (!existsSync(file)) return false;
  const serviceAccount = JSON.parse(readFileSync(file, "utf8"));
  initializeApp({ credential: cert(serviceAccount) });
  return true;
}

export async function sendPushNotification(input: {
  token: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}): Promise<string> {
  if (!initFirebasePush()) {
    throw new Error(
      `Firebase service account not found at ${firebaseServiceAccountPath()}`,
    );
  }
  return getMessaging().send({
    token: input.token,
    notification: { title: input.title, body: input.body },
    data: input.data,
    android: {
      priority: "high",
      notification: {
        channelId: "ipa_push",
        sound: "default",
      },
    },
    apns: {
      payload: {
        aps: { sound: "default" },
      },
    },
  });
}
