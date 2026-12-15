import { getApp, getApps, initializeApp } from "firebase/app";
import { getAnalytics, isSupported } from "firebase/analytics";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env["VITE_FIREBASE_API_KEY"] || "AIzaSyANnpGv1-DaBJUMEIhhHkCqmF0ZCSsJUYk",
  authDomain: import.meta.env["VITE_FIREBASE_AUTH_DOMAIN"] || "hr-managment-5ed6c.firebaseapp.com",
  projectId: import.meta.env["VITE_FIREBASE_PROJECT_ID"] || "hr-managment-5ed6c",
  storageBucket:
    import.meta.env["VITE_FIREBASE_STORAGE_BUCKET"] || "hr-managment-5ed6c.firebasestorage.app",
  messagingSenderId: import.meta.env["VITE_FIREBASE_MESSAGING_SENDER_ID"] || "592062430802",
  appId: import.meta.env["VITE_FIREBASE_APP_ID"] || "1:592062430802:web:59ecb476d36771f4dfe98b",
  measurementId: import.meta.env["VITE_FIREBASE_MEASUREMENT_ID"] || "G-SZ384YXQWW",
};

// Initialize Firebase once across SSR/client reloads
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize services
export const db = getFirestore(app);
export const auth = getAuth(app);

// Initialize Analytics in browser only when supported
export const analyticsPromise =
  typeof window !== "undefined" && firebaseConfig.measurementId
    ? isSupported()
        .then((supported) => (supported ? getAnalytics(app) : null))
        .catch(() => null)
    : Promise.resolve(null);

export default app;
