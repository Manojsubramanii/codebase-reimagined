
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getAnalytics, isSupported } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyANnpGv1-DaBJUMEIhhHkCqmF0ZCSsJUYk",
  authDomain: "hr-managment-5ed6c.firebaseapp.com",
  projectId: "hr-managment-5ed6c",
  storageBucket: "hr-managment-5ed6c.firebasestorage.app",
  messagingSenderId: "592062430802",
  appId: "1:592062430802:web:59ecb476d36771f4dfe98b",
  measurementId: "G-SZ384YXQWW",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

export const analyticsPromise = isSupported().then((supported) =>
  supported ? getAnalytics(app) : null
);

export default app;
