
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getAnalytics, isSupported } from "firebase/analytics";

const firebaseConfig = {
  apiKey: import.meta.env["VITE_FIREBASE_API_KEY"] || "demo-api-key",
  authDomain: import.meta.env["VITE_FIREBASE_AUTH_DOMAIN"] || "demo.firebaseapp.com",
  projectId: import.meta.env["VITE_FIREBASE_PROJECT_ID"] || "demo-project",
  storageBucket: import.meta.env["VITE_FIREBASE_STORAGE_BUCKET"] || "",
  messagingSenderId: import.meta.env["VITE_FIREBASE_MESSAGING_SENDER_ID"] || "",
  appId: import.meta.env["VITE_FIREBASE_APP_ID"] || "",
  measurementId: import.meta.env["VITE_FIREBASE_MEASUREMENT_ID"] || "",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

export const analyticsPromise =
  typeof window !== "undefined" && firebaseConfig.measurementId
    ? isSupported().then((supported) => (supported ? getAnalytics(app) : null)).catch(() => null)
    : Promise.resolve(null);

export default app;
