
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyANnpGv1-DaBJUMEIhhHkCqmF0ZCSsJUYk",
  authDomain: "hr-managment-5ed6c.firebaseapp.com",
  projectId: "hr-managment-5ed6c",
  storageBucket: "hr-managment-5ed6c.firebasestorage.app",
  messagingSenderId: "592062430802",
  appId: "1:592062430802:web:59ecb476d36771f4dfe98b",
  measurementId: "G-SZ384YXQWW"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize services
export const db = getFirestore(app);
export const auth = getAuth(app);

// Initialize Analytics in browser
export const analytics =
  typeof window !== "undefined"
    ? getAnalytics(app)
    : null;

export default app;
